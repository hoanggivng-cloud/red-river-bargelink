"""Recovery proof checks, independent of mutable old expected digests."""

import hashlib
import json
import subprocess
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = Path(__file__).resolve().parent


class RecoveryTests(unittest.TestCase):
    def test_every_recovered_payload_matches_historical_hash(self):
        rows = json.loads((OUT / "recovery_inventory.json").read_text()) + json.loads(
            (OUT / "additional_recovery_inventory.json").read_text()
        )
        self.assertEqual(len(rows), 56)
        with zipfile.ZipFile(OUT / "recovered_originals.zip") as archive:
            self.assertEqual(len(archive.namelist()), 56)
            for row in rows:
                body = archive.read(row["file"])
                self.assertEqual(
                    hashlib.sha256(body).hexdigest(), row["historical_sha256"]
                )
                self.assertNotEqual(
                    hashlib.sha256(body + b" ").hexdigest(), row["historical_sha256"]
                )

    def test_agents_is_exact_git_object(self):
        raw = subprocess.check_output(
            ["git", "cat-file", "blob", "ff4f1128ba5434e68255e38493c3a639edfd189d"],
            cwd=ROOT,
        )
        with zipfile.ZipFile(OUT / "recovered_originals.zip") as archive:
            self.assertEqual(archive.read("AGENTS.md"), raw)

    def test_restoration_does_not_change_normalized_original_content(self):
        rows = json.loads((OUT / "recovery_inventory.json").read_text())
        with zipfile.ZipFile(OUT / "recovered_originals.zip") as archive:
            for row in rows:
                name = row["file"]
                if name == "AGENTS.md":
                    continue
                raw = (ROOT / name).read_bytes()
                restored = archive.read(name)
                if (
                    name.endswith("protected_inputs.json")
                    and row["classification"] == "UNEXPLAINED"
                ):
                    self.assertEqual(json.loads(raw), json.loads(restored))
                else:
                    self.assertEqual(
                        raw.replace(b"\r\n", b"\n"), restored.replace(b"\r\n", b"\n")
                    )

    def test_fresh_evidence_has_independent_hash_and_access_time(self):
        rows = json.loads((OUT / "acquisition.json").read_text())
        self.assertEqual(len(rows), 5)
        for row in rows:
            self.assertEqual(
                hashlib.sha256((ROOT / row["evidence_file"]).read_bytes()).hexdigest(),
                row["sha256"],
            )
            self.assertRegex(
                row["accessed_at"], r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$"
            )
            self.assertEqual(row["http_status"], 200)


if __name__ == "__main__":
    unittest.main()
