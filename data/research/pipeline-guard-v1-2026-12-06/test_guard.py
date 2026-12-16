"""Negative/positive tests for guard.py and restore_evidence.py on a synthetic mini-repo (never touches real data).

Run: python -m unittest discover -s data/research/pipeline-guard-v1-2026-12-06 -p "test_guard.py" -v
"""
import ast
import hashlib
import importlib
import json
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
guard = importlib.import_module("guard")
restore = importlib.import_module("restore_evidence")
sha = lambda b: hashlib.sha256(b).hexdigest()

REC = "data/research/provenance-recovery-v1-2026-11-24"
HIST_REL = "data/research/road-access-v1-2026-11-23/protected_inputs.json"
EXT = "data/road_routing/evidence/road.graphml"
HTML = "data/research/road-price-v1-2026-11-23/evidence/page.html"
CSV = "data/collection/kcn_bac_ninh_cu_raw.csv"
PLAIN = "data/plain.txt"
ACQ = REC + "/acquisition.json"
ORIGINAL_HTML = b"<html>\r\nmixed\nEOL \r\n</html>\n"  # the "acquired" bytes: mixed CRLF/LF, git would not preserve them


def write(root, rel, data):
    p = root / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(data)


class MiniRepo(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.addCleanup(self._tmp.cleanup)
        write(self.root, "data/research_dataset.py", b"# marker\n")
        write(self.root, PLAIN, b"plain\n")
        write(self.root, EXT, b"graph-bytes")
        csv_original = b"a,b\r\n1,2\r\n"  # locked digest is the CRLF form
        write(self.root, CSV, csv_original)
        write(self.root, HTML, ORIGINAL_HTML)
        acq = b'{"a": 1}\r\n'
        write(self.root, ACQ, acq)
        write(self.root, "data/research/tv1-scenario-inputs-v1-2026-11-24/x.json", b"x")
        write(self.root, "data/research/tv1-scenario-signoff-v1-2026-11-24/y.json", b"y")
        manifest = {"sha256": {"data/research/tv1-scenario-inputs-v1-2026-11-24/x.json": sha(b"x")}}
        write(self.root, "data/research/tv1-scenario-inputs-v1-2026-11-24/manifest.json", json.dumps(manifest).encode())
        manifest = {"sha256": {"data/research/tv1-scenario-signoff-v1-2026-11-24/y.json": sha(b"y")}}
        write(self.root, "data/research/tv1-scenario-signoff-v1-2026-11-24/manifest.json", json.dumps(manifest).encode())
        write(self.root, REC + "/manifest.json", json.dumps({"package_sha256": {"acquisition.json": sha(acq)}}).encode())
        # historical lock holds the LF-normalized hash of the html (what git stored); v2 supersedes it with the acquired hash
        lf_html = ORIGINAL_HTML.replace(b"\r\n", b"\n")
        hist = {PLAIN: sha(b"plain\n"), EXT: sha(b"graph-bytes"), CSV: sha(csv_original), HTML: sha(lf_html),
                ".cache/worktrees/f5-offline/x.py": sha(b"zzz"), "README.md": sha(b"readme")}
        write(self.root, HIST_REL, json.dumps(hist).encode())
        write(self.root, "README.md", b"readme")
        entries = {k: v for k, v in hist.items() if k.startswith("data/")}
        entries[HTML] = sha(ORIGINAL_HTML)
        self.v2 = {"supersedes": {HTML: {"old_sha256_lf_normalized": sha(lf_html), "new_sha256_acquired_bytes": sha(ORIGINAL_HTML)}},
                   "entries": entries}
        v2_path = self.root / "v2.json"
        v2_path.write_bytes(json.dumps(self.v2).encode())
        self.v2_path = v2_path
        self.addCleanup(lambda: guard.configure(HERE.parents[2], None))
        guard.configure(self.root, v2_path)
        self.assertEqual(guard.EXTERNAL_UNTRACKED, {EXT})


class GuardDetection(MiniRepo):
    def result(self):
        return guard.evaluate()

    def test_clean_tree_passes(self):
        r = self.result()
        self.assertEqual(r["status"], "PASS", r)
        self.assertEqual(r["layer_c"]["worktree_local_not_applicable"], [".cache/worktrees/f5-offline/x.py (missing)"])

    def test_modified_file_is_detected(self):
        write(self.root, PLAIN, b"tampered\n")
        r = self.result()
        self.assertEqual(r["status"], "FAIL")
        self.assertEqual(r["layer_b"]["changed"], [PLAIN])

    def test_missing_file_is_detected_as_missing_not_pass(self):
        (self.root / PLAIN).unlink()
        r = self.result()
        self.assertEqual(r["status"], "FAIL")
        self.assertEqual(r["layer_b"]["missing"], [PLAIN])

    def test_lf_normalized_evidence_is_rejected_not_silently_accepted(self):
        write(self.root, HTML, ORIGINAL_HTML.replace(b"\r\n", b"\n"))  # the exact failure seen on main
        self.assertEqual(self.result()["layer_b"]["changed"], [HTML])

    def test_layer_a_missing_and_modified_do_not_crash(self):
        (self.root / "data/research/tv1-scenario-signoff-v1-2026-11-24/y.json").unlink()
        write(self.root, "data/research/tv1-scenario-inputs-v1-2026-11-24/x.json", b"changed")
        r = self.result()
        self.assertEqual(r["status"], "FAIL")
        self.assertTrue(any("MISSING" in p for p in r["layer_a"]["problems"]))
        self.assertTrue(any("mismatch" in p for p in r["layer_a"]["problems"]))

    def test_layer_a_recovery_package_missing(self):
        (self.root / ACQ).unlink()
        self.assertIn("Recovery package MISSING: acquisition.json", self.result()["layer_a"]["problems"])

    def test_external_artifact_absent_is_not_verified_never_pass(self):
        (self.root / EXT).unlink()
        r = self.result()
        self.assertEqual(r["status"], "NOT_VERIFIED")
        self.assertEqual(r["layer_b"]["external_missing"], [EXT])
        self.assertTrue(any("NOT_VERIFIED" in b for b in guard.layer_b()[0]))  # export-check stays fail-closed

    def test_external_artifact_found_in_external_root_passes_and_wrong_hash_fails(self):
        (self.root / EXT).unlink()
        with tempfile.TemporaryDirectory() as ext:
            write(Path(ext), EXT, b"graph-bytes")
            guard.configure(self.root, self.v2_path, [ext])
            self.assertEqual(self.result()["status"], "PASS")
            write(Path(ext), EXT, b"other-graph")
            r = self.result()
            self.assertEqual((r["status"], r["layer_b"]["external_mismatch"]), ("FAIL", [EXT]))

    def test_crlf_reconstruction_only_when_hash_matches(self):
        write(self.root, CSV, b"a,b\n1,2\n")  # LF form of the locked CRLF file -> reconstructible, accepted
        self.assertEqual(self.result()["status"], "PASS")
        write(self.root, CSV, b"a,b\n9,9\n")  # different content -> must fail even though it is "LF"
        self.assertEqual(self.result()["layer_b"]["changed"], [CSV])

    def test_undeclared_manifest_change_is_detected(self):
        self.v2["entries"][PLAIN] = sha(b"something else")
        self.v2_path.write_bytes(json.dumps(self.v2).encode())
        r = self.result()
        self.assertEqual(r["status"], "FAIL")
        self.assertIn("Undeclared manifest change: " + PLAIN, r["layer_b"]["manifest_problems"])

    def test_cli_exit_codes(self):
        self.assertEqual(guard.main([]), 0)
        write(self.root, PLAIN, b"tampered\n")
        self.assertEqual(guard.main([]), 1)
        write(self.root, PLAIN, b"plain\n")
        (self.root / EXT).unlink()
        self.assertEqual(guard.main([]), 2)


class GuardIndependence(unittest.TestCase):
    def test_report_path_is_standard_library_only(self):
        tree = ast.parse((HERE / "guard.py").read_text(encoding="utf-8"))
        top = set()
        for node in tree.body:  # module-level imports only; ensure_f5input imports lazily inside a function
            if isinstance(node, ast.Import):
                top.update(a.name.split(".")[0] for a in node.names)
            elif isinstance(node, ast.ImportFrom):
                top.add((node.module or "").split(".")[0])
        self.assertTrue(top <= set(sys.stdlib_module_names), top - set(sys.stdlib_module_names))

    def test_no_absolute_or_worktree_path_literals_in_guard_logic(self):
        code = (HERE / "guard.py").read_text(encoding="utf-8")
        for needle in ("E:\\", "C:\\", "/Users/", "Path('/", 'Path("/'):
            self.assertNotIn(needle, code)
        # .cache/worktrees may be mentioned in docs/messages, but never joined to a path or read
        self.assertNotIn('/ ".cache', code)
        self.assertNotIn("/ '.cache", code)


class RestoreEvidence(MiniRepo):
    def run_restore(self, *args):
        return restore.main(list(args))

    def setUp(self):
        super().setUp()
        self.addCleanup(lambda: [setattr(restore, k, v) for k, v in self._saved.items()])
        self._saved = {"ROOT": restore.ROOT, "V2": restore.V2, "ZIP": restore.ZIP}
        restore.ROOT, restore.V2 = self.root, self.v2_path
        restore.ZIP = self.root / REC / "recovered_originals.zip"
        with zipfile.ZipFile(restore.ZIP, "w") as zf:
            zf.writestr(HTML, ORIGINAL_HTML)
        # simulate the failing checkout: git stored the LF-normalized evidence
        write(self.root, HTML, ORIGINAL_HTML.replace(b"\r\n", b"\n"))
        write(self.root, CSV, b"a,b\n1,2\n")

    def test_dry_run_writes_nothing(self):
        before = (self.root / HTML).read_bytes()
        self.assertEqual(self.run_restore(), 0)
        self.assertEqual((self.root / HTML).read_bytes(), before)

    def test_apply_requires_backup_dir(self):
        with self.assertRaises(SystemExit):
            self.run_restore("--apply")

    def test_apply_preserves_current_bytes_then_restores_exact_locked_bytes(self):
        lf = (self.root / HTML).read_bytes()
        with tempfile.TemporaryDirectory() as backup:
            self.assertEqual(self.run_restore("--apply", "--backup-dir", str(Path(backup) / "b")), 0)
            self.assertEqual((Path(backup) / "b" / HTML).read_bytes(), lf)
            self.assertTrue((Path(backup) / "b" / "restore_manifest.json").exists())
        self.assertEqual(sha((self.root / HTML).read_bytes()), sha(ORIGINAL_HTML))
        self.assertEqual(sha((self.root / CSV).read_bytes()), self.v2["entries"][CSV])

    def test_refuses_to_use_a_source_whose_hash_differs(self):
        with zipfile.ZipFile(restore.ZIP, "w") as zf:
            zf.writestr(HTML, ORIGINAL_HTML + b"tampered")
        before = (self.root / HTML).read_bytes()
        self.assertEqual(self.run_restore(), 1)  # BLOCKED_EVIDENCE_ORIGINAL_MISSING
        with tempfile.TemporaryDirectory() as backup:
            self.assertEqual(self.run_restore("--apply", "--backup-dir", str(Path(backup) / "b")), 1)
        self.assertEqual((self.root / HTML).read_bytes(), before)  # untouched; nothing guessed or normalized

    def test_refuses_non_empty_backup_dir(self):
        with tempfile.TemporaryDirectory() as backup:
            (Path(backup) / "keep.txt").write_text("x")
            with self.assertRaises(SystemExit):
                self.run_restore("--apply", "--backup-dir", backup)


if __name__ == "__main__":
    unittest.main()
