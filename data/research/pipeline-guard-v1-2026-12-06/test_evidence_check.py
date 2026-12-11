"""Tests for evidence_check.py (C13 with controlled LOCAL_ONLY). Synthetic mini-repos only; stdlib unittest.

python -m unittest discover -s data/research/pipeline-guard-v1-2026-12-06 -p test_evidence_check.py
"""
import copy
import csv
import hashlib
import importlib.util
import io
import json
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location("evidence_check", HERE / "evidence_check.py")
EC = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(EC)

PKG = "data/research/demo-pkg"
LOCAL = f"{PKG}/evidence/full-text.pdf"
NORMAL = f"{PKG}/evidence/extract.csv"
LOCAL_BYTES, NORMAL_BYTES = b"%PDF-1.4 full text", b"quote,value\nabc,1\n"
H = lambda b: hashlib.sha256(b).hexdigest()
REG_COLS = ["evidence_id", "source_name", "source_url", "accessed_at", "evidence_file", "evidence_sha256",
            "text_sidecar", "text_sidecar_sha256", "supporting_files", "data_status", "quote"]


def register_rows():
    return [
        {"evidence_id": "EV_LOCAL", "source_name": "Publisher A", "source_url": "https://example.org/a.pdf",
         "accessed_at": "2026-12-08T04:00:00Z", "evidence_file": LOCAL, "evidence_sha256": H(LOCAL_BYTES),
         "text_sidecar": "", "text_sidecar_sha256": "", "supporting_files": "", "data_status": "REAL_UNVERIFIED", "quote": "q"},
        {"evidence_id": "EV_NORMAL", "source_name": "Publisher B", "source_url": "https://example.org/b",
         "accessed_at": "2026-12-08T04:00:00Z", "evidence_file": NORMAL, "evidence_sha256": H(NORMAL_BYTES),
         "text_sidecar": "", "text_sidecar_sha256": "", "supporting_files": "", "data_status": "REAL_UNVERIFIED", "quote": "q"},
    ]


def manifest_v19(**override):
    """DATA-19 layout: top-level reason, sha256_recorded, evidence_ids, publisher."""
    entry = {"sha256_recorded": H(LOCAL_BYTES), "evidence_ids": ["EV_LOCAL"], "publisher": "Publisher A",
             "rights_evidence": "copyright line only"}
    entry.update(override)
    return {"inputs_sha256": {NORMAL: H(NORMAL_BYTES)},
            "local_only_evidence": {"reason": "redistribution right not verified", "files": {LOCAL: entry}}}


def manifest_v20(**override):
    """DATA-20A layout: per-file sha256, evidence_id, source_url, accessed_at, reason."""
    entry = {"sha256": H(LOCAL_BYTES), "evidence_id": "EV_LOCAL", "source_url": "https://example.org/a.pdf",
             "accessed_at": "2026-12-08T04:00:00Z", "reason": "NOT_REDISTRIBUTED_LICENCE_NOT_VERIFIED"}
    entry.update(override)
    return {"inputs_sha256": {}, "local_only_evidence": {"files": {LOCAL: entry}}}


class MiniRepo:
    def __init__(self, manifest, rows=None, local_present=False, local_bytes=LOCAL_BYTES, normal_present=True,
                 normal_bytes=NORMAL_BYTES):
        self.td = tempfile.TemporaryDirectory()
        self.root = Path(self.td.name)
        (self.root / "AGENTS.md").write_text("x", encoding="utf-8")
        pkg = self.root / PKG
        (pkg / "evidence").mkdir(parents=True)
        buf = io.StringIO(newline="")
        w = csv.DictWriter(buf, fieldnames=REG_COLS, lineterminator="\n")
        w.writeheader()
        w.writerows(rows if rows is not None else register_rows())
        (pkg / "evidence_register.csv").write_text(buf.getvalue(), encoding="utf-8")
        if manifest is not None:
            (pkg / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
        if local_present:
            (self.root / LOCAL).write_bytes(local_bytes)
        if normal_present:
            (self.root / NORMAL).write_bytes(normal_bytes)

    def __enter__(self):
        return EC.run(self.root)

    def __exit__(self, *exc):
        self.td.cleanup()


def statuses(report):
    return {k for k in report["counts"]}


class NormalEvidence(unittest.TestCase):
    def test_present_with_matching_hash_passes(self):
        with MiniRepo(manifest_v19()) as rep:
            self.assertEqual(rep["counts"].get("PASS"), 1)

    def test_missing_normal_file_fails(self):
        with MiniRepo(manifest_v19(), normal_present=False) as rep:
            self.assertEqual(rep["result"], "FAIL")
            self.assertEqual([f["file"] for f in rep["failures"]], [NORMAL])
            self.assertEqual(rep["failures"][0]["status"], "FAIL_MISSING")

    def test_hash_mismatch_fails(self):
        with MiniRepo(manifest_v19(), normal_bytes=b"changed") as rep:
            self.assertIn("FAIL_HASH", statuses(rep))

    def test_missing_file_without_any_manifest_fails(self):
        with MiniRepo(None) as rep:          # no LOCAL_ONLY declaration at all
            self.assertIn("FAIL_MISSING", statuses(rep))
            self.assertIn(LOCAL, [f["file"] for f in rep["failures"]])


class ValidLocalOnly(unittest.TestCase):
    def test_absent_with_complete_metadata_is_accepted_not_verified(self):
        for manifest in (manifest_v19(), manifest_v20()):
            layout = "v19" if "reason" in manifest["local_only_evidence"] else "v20"
            with self.subTest(layout=layout), MiniRepo(manifest) as rep:
                self.assertEqual(rep["result"], "PASS_WITH_LOCAL_ONLY_NOT_VERIFIED")
                self.assertEqual(rep["counts"].get("LOCAL_ONLY_ABSENT"), 1)
                self.assertNotIn("PASS", [r["status"] for r in rep["local_only_absent"]])

    def test_present_local_file_is_hash_checked(self):
        with MiniRepo(manifest_v19(), local_present=True) as rep:
            self.assertEqual(rep["counts"].get("LOCAL_ONLY_VERIFIED"), 1)
            self.assertEqual(rep["result"], "PASS")

    def test_real_verified_on_absent_local_only_is_warned(self):
        rows = register_rows()
        rows[0]["data_status"] = "REAL_VERIFIED"
        with MiniRepo(manifest_v19(), rows=rows) as rep:
            self.assertTrue(rep["warnings"])


class InvalidLocalOnly(unittest.TestCase):
    def assert_rejected(self, manifest, rows=None):
        with MiniRepo(manifest, rows=rows) as rep:
            self.assertEqual(rep["result"], "FAIL")
            self.assertIn("FAIL_LOCAL_ONLY_META", statuses(rep))
            self.assertIn("FAIL_MISSING", statuses(rep), "an invalid declaration must not excuse the missing file")
            return rep

    def test_present_local_file_with_wrong_hash_fails(self):
        with MiniRepo(manifest_v19(), local_present=True, local_bytes=b"tampered") as rep:
            self.assertIn("FAIL_LOCAL_ONLY_HASH", statuses(rep))

    def test_missing_sha256(self):
        self.assert_rejected(manifest_v19(sha256_recorded=""))
        self.assert_rejected(manifest_v20(sha256="abc"))

    def test_missing_reason(self):
        m = manifest_v19()
        del m["local_only_evidence"]["reason"]
        self.assert_rejected(m)
        self.assert_rejected(manifest_v20(reason=""))

    def test_missing_url_or_date_or_publisher(self):
        rows = register_rows()
        rows[0]["source_url"] = ""
        self.assert_rejected(manifest_v19(), rows=rows)
        rows = register_rows()
        rows[0]["accessed_at"] = "08/12/2026"
        self.assert_rejected(manifest_v19(), rows=rows)
        rows = register_rows()
        rows[0]["source_name"] = ""
        self.assert_rejected(manifest_v19(publisher=""), rows=rows)
        self.assert_rejected(manifest_v20(source_url="http://example.org/a.pdf"))

    def test_inconsistent_register_link(self):
        self.assert_rejected(manifest_v19(evidence_ids=["EV_UNKNOWN"]))
        self.assert_rejected(manifest_v19(evidence_ids=["EV_NORMAL"]))          # that row does not cite the path
        self.assert_rejected(manifest_v19(evidence_ids=[]))
        rows = register_rows()
        rows[0]["evidence_sha256"] = "0" * 64                                     # register and declaration disagree
        self.assert_rejected(manifest_v19(), rows=rows)

    def test_cannot_be_distributed_and_local_only(self):
        m = manifest_v19()
        m["inputs_sha256"][LOCAL] = H(LOCAL_BYTES)
        self.assert_rejected(m)

    def test_path_outside_package(self):
        m = manifest_v19()
        files = m["local_only_evidence"]["files"]
        files["data/other/evidence/x.pdf"] = copy.deepcopy(files[LOCAL])
        with MiniRepo(m) as rep:
            self.assertTrue(any("outside its package" in p for p in rep["local_only_problems"]))

    def test_local_only_cannot_hide_an_undeclared_missing_file(self):
        with MiniRepo(manifest_v19(), normal_present=False) as rep:
            self.assertEqual(rep["counts"].get("LOCAL_ONLY_ABSENT"), 1)
            self.assertEqual(rep["counts"].get("FAIL_MISSING"), 1)
            self.assertEqual(rep["result"], "FAIL")


class Cli(unittest.TestCase):
    def test_exit_codes(self):
        with tempfile.TemporaryDirectory() as td:
            out = Path(td) / "r.json"
            repo = MiniRepo(manifest_v19())
            try:
                self.assertEqual(EC.main(["--root", str(repo.root), "--json", str(out)]), 0)
                self.assertEqual(json.loads(out.read_text(encoding="utf-8"))["result"], "PASS_WITH_LOCAL_ONLY_NOT_VERIFIED")
                (repo.root / NORMAL).unlink()
                self.assertEqual(EC.main(["--root", str(repo.root)]), 1)
            finally:
                repo.td.cleanup()


if __name__ == "__main__":
    unittest.main()
