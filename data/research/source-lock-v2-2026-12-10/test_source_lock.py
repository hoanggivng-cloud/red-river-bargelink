"""Tests for Source Lock v2 (TV2-DATA-13L). Standard library unittest; synthetic mini-repos plus read-only checks of the
real lock. python -m unittest discover -s data/research/source-lock-v2-2026-12-10 -p test_source_lock.py
"""
import hashlib
import importlib.util
import json
import os
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = next(p for p in HERE.parents if (p / "data/source_lock.py").is_file())


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


SL = load("source_lock", ROOT / "data/source_lock.py")
BUILD = load("build_source_lock_v2", HERE / "build_source_lock_v2.py")
TEC = load("test_evidence_check", ROOT / "data/research/pipeline-guard-v1-2026-12-06/test_evidence_check.py")
H = lambda b: hashlib.sha256(b).hexdigest()

DATA = "data/research/demo/table.csv"
EXT = "data/road_routing/evidence/road.graphml"
SNAP = "data/research/demo/protected_inputs.json"
APP = "apps/backend/src/main.ts"
WT = ".cache/worktrees/f5-offline/services/optimizer/src/x.py"
SECRET = "apps/backend/.env"
DATA_BYTES, EXT_BYTES = b"a,b\n1,2\n", b"<graphml/>"


class Mini:
    """Mini repository with one historical snapshot and a matching source lock v2."""

    def __init__(self, data_bytes=DATA_BYTES, ext_bytes=None, lock_patch=None, snapshot_extra=None, write_data=True):
        self.td = tempfile.TemporaryDirectory()
        self.root = Path(self.td.name)
        snapshot = {DATA: H(DATA_BYTES), EXT: H(EXT_BYTES), APP: H(b"app"), WT: H(b"wt"), SECRET: H(b"secret")}
        snapshot.update(snapshot_extra or {})
        (self.root / SNAP).parent.mkdir(parents=True)
        (self.root / SNAP).write_text(json.dumps(snapshot), encoding="utf-8")
        if write_data:
            (self.root / DATA).write_bytes(data_bytes)
        if ext_bytes is not None:
            self.ext_root = self.root / "external"
            (self.ext_root / EXT).parent.mkdir(parents=True)
            (self.ext_root / EXT).write_bytes(ext_bytes)
        else:
            self.ext_root = None
        # A secret path that cannot be read: verification must never open it.
        (self.root / SECRET).mkdir(parents=True)
        self.lock = {
            "repo_managed": {DATA: H(DATA_BYTES)},
            "external_required": {EXT: {"sha256": H(EXT_BYTES)}},
            "supersedes": {},
            "historical_transitions": {},
            "historical_locks": {SNAP: {"sha256": H((self.root / SNAP).read_bytes())}},
            "historical_entry_classes": {"APPLICATION_SOURCE": {APP: "app"}, "HISTORICAL_ONLY": {WT: "worktree"},
                                         "SECRET_EXCLUDED": {SECRET: "secret"}},
        }
        if lock_patch:
            lock_patch(self.lock)
        (self.root / SL.LOCK_REL).parent.mkdir(parents=True)
        (self.root / SL.LOCK_REL).write_text(json.dumps(self.lock), encoding="utf-8")

    def verify(self):
        roots = [self.ext_root] if self.ext_root else []
        return SL.verify_historical_lock(self.root / SNAP, root=self.root, extra_roots=roots, quiet=True)

    def report(self):
        roots = [self.ext_root] if self.ext_root else []
        snapshot = json.loads((self.root / SNAP).read_text(encoding="utf-8"))
        return SL.verify_entries(snapshot, root=self.root, lock=self.lock, extra_roots=roots)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.td.cleanup()


class ProtectedInputs(unittest.TestCase):
    def setUp(self):
        self._env = os.environ.pop(SL.EXTERNAL_ENV, None)

    def tearDown(self):
        if self._env is not None:
            os.environ[SL.EXTERNAL_ENV] = self._env

    def test_01_valid_protected_inputs_pass(self):
        with Mini(ext_bytes=EXT_BYTES) as m:
            self.assertEqual(len(m.verify()), 5)
            self.assertEqual(m.report()["status"], "PASS")

    def test_02_modified_repo_file_fails(self):
        with Mini(data_bytes=b"a,b\n1,3\n") as m, self.assertRaisesRegex(SL.SourceLockError, "HASH_MISMATCH data/research/demo/table.csv"):
            m.verify()

    def test_03_lock_hash_not_matching_file_fails(self):
        def patch(lock):
            lock["repo_managed"][DATA] = H(b"other")
            lock["historical_transitions"][DATA] = {"sha256": H(b"other"), "historical_sha256": [H(DATA_BYTES)]}
        with Mini(lock_patch=patch) as m, self.assertRaisesRegex(SL.SourceLockError, "HASH_MISMATCH"):
            m.verify()

    def test_03b_undocumented_historical_change_fails(self):
        def patch(lock):
            lock["repo_managed"][DATA] = H(b"x")
        with Mini(data_bytes=b"x", lock_patch=patch) as m, self.assertRaisesRegex(SL.SourceLockError, "UNDOCUMENTED_CHANGE"):
            m.verify()

    def test_04_missing_repo_file_fails(self):
        with Mini(write_data=False) as m, self.assertRaisesRegex(SL.SourceLockError, "MISSING data/research/demo/table.csv"):
            m.verify()

    def test_05_external_absent_is_not_verified_never_pass(self):
        with Mini() as m:
            rep = m.report()
            self.assertEqual(rep["status"], "NOT_VERIFIED")
            self.assertEqual(rep["fail"], [])
            self.assertTrue(rep["not_verified"][0].startswith("EXTERNAL_NOT_PROVIDED " + EXT))
            self.assertEqual(len(m.verify()), 5)  # builders continue; the guard reports NOT_VERIFIED

    def test_06_external_wrong_hash_fails(self):
        with Mini(ext_bytes=b"<graphml>changed</graphml>") as m, self.assertRaisesRegex(SL.SourceLockError, "EXTERNAL_HASH_MISMATCH"):
            m.verify()

    def test_unclassified_entry_fails(self):
        with Mini(snapshot_extra={"data/research/demo/new.csv": H(b"n")}) as m, self.assertRaisesRegex(SL.SourceLockError, "UNCLASSIFIED data/research/demo/new.csv"):
            m.verify()

    def test_modified_historical_snapshot_fails(self):
        with Mini() as m:
            (m.root / SNAP).write_text(json.dumps({DATA: H(DATA_BYTES)}), encoding="utf-8")
            with self.assertRaisesRegex(SL.SourceLockError, "historical snapshot .* changed"):
                m.verify()

    def test_secret_and_non_repo_entries_are_never_read(self):
        with Mini(ext_bytes=EXT_BYTES) as m:  # SECRET is a directory: reading it would raise
            rep = m.report()
            self.assertEqual(rep["status"], "PASS")
            self.assertEqual(rep["counts"]["SECRET_EXCLUDED"], 1)
            self.assertEqual(rep["counts"]["HISTORICAL_ONLY"], 1)


class LocalOnlyUnderC13(unittest.TestCase):
    """Local-only evidence is not a protected input: C13 (evidence_check.py) decides, unchanged."""

    def test_07_valid_local_only_follows_c13(self):
        with TEC.MiniRepo(TEC.manifest_v20()) as rep:
            self.assertEqual(rep["result"], "PASS_WITH_LOCAL_ONLY_NOT_VERIFIED")

    def test_08_local_only_bad_metadata_fails(self):
        for manifest in (TEC.manifest_v20(sha256="abc"), TEC.manifest_v20(source_url="http://example.org/a.pdf")):
            with self.subTest(manifest=manifest), TEC.MiniRepo(manifest) as rep:
                self.assertEqual(rep["result"], "FAIL")


class RealLock(unittest.TestCase):
    """Read-only checks of the committed lock (clean checkout behaviour)."""

    @classmethod
    def setUpClass(cls):
        cls.lock = json.loads((ROOT / SL.LOCK_REL).read_text(encoding="utf-8"))
        cls.v2 = json.loads((ROOT / BUILD.V2).read_text(encoding="utf-8-sig"))

    def test_09_lock_is_reproducible_from_its_inputs(self):
        body, sums = BUILD.build()
        self.assertEqual((HERE / "source_lock_v2.json").read_bytes(), body)
        self.assertEqual((HERE / "SHA256SUMS.external").read_bytes(), sums)

    def test_09b_every_historical_snapshot_verifies_without_external_root(self):
        env = os.environ.pop(SL.EXTERNAL_ENV, None)
        try:
            for rel in self.lock["historical_locks"]:
                snap = json.loads((ROOT / rel).read_bytes().decode("utf-8-sig"))
                rep = SL.verify_entries(snap, root=ROOT, lock=self.lock, label=rel)
                self.assertEqual(rep["fail"], [], rel)
                if not (ROOT / "data/road_routing/evidence/road.graphml").is_file():
                    self.assertEqual(rep["status"], "NOT_VERIFIED", rel)
        finally:
            if env is not None:
                os.environ[SL.EXTERNAL_ENV] = env

    def test_10_lock_changes_only_declared_rows_and_no_evidence_or_base(self):
        current = {**self.lock["repo_managed"], **{p: e["sha256"] for p, e in self.lock["external_required"].items()}}
        changed = {p for p, h in self.v2["entries"].items() if current[p] != h}
        self.assertEqual(changed, set(self.lock["supersedes"]))
        allowed = {"BUILDER_LOCK_DELEGATION", "REGENERATED_MANIFEST", "RESTORED_ORIGINAL_SNAPSHOT_BYTES"}
        for path, row in self.lock["supersedes"].items():
            self.assertIn(row["change"], allowed, path)
            self.assertNotIn("/evidence/", path)
            self.assertFalse(path.startswith("data/research/research-dataset-v1-2026-11-24/"), path)  # BASE
            self.assertTrue(path.endswith((".py", "/manifest.json", "/protected_inputs.json")), path)

    def test_secret_never_listed_as_input(self):
        for path in self.lock["repo_managed"]:
            self.assertFalse(path.rsplit("/", 1)[-1] == ".env", path)
        self.assertEqual(list(self.lock["historical_entry_classes"]["SECRET_EXCLUDED"]), ["apps/backend/.env"])

    def test_no_absolute_or_machine_paths(self):
        text = (HERE / "source_lock_v2.json").read_text(encoding="utf-8") + (HERE / "external_artifacts.json").read_text(encoding="utf-8")
        for bad in (":\\\\", "E:/", "C:/", "/Users/", "/home/"):
            self.assertNotIn(bad, text)

    def test_supersede_row_with_wrong_hash_breaks_the_build(self):
        rows = (HERE / "supersedes.csv").read_text(encoding="utf-8").splitlines()
        self.assertGreater(len(rows), 1)
        with tempfile.TemporaryDirectory() as td:
            fake = Path(td) / "supersedes.csv"
            first = rows[1].split(",")
            first[2] = "0" * 64
            fake.write_text("\n".join([rows[0], ",".join(first), *rows[2:]]) + "\n", encoding="utf-8")
            saved = BUILD.HERE
            try:
                for name in ("external_artifacts.json",):
                    (Path(td) / name).write_bytes((HERE / name).read_bytes())
                BUILD.HERE = Path(td)
                with self.assertRaisesRegex(SystemExit, "declared new hash does not equal"):
                    BUILD.build()
            finally:
                BUILD.HERE = saved


if __name__ == "__main__":
    unittest.main()
