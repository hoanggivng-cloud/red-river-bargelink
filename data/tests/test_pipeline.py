"""Regression checks use the archived project data; no fabricated logistics rows."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import pipeline as p


class PipelineTests(unittest.TestCase):
    def test_recreate_three_missing_views_and_preserve_existing_files(self):
        views = (
            "data/processed/nodes_pending.csv",
            "data/processed/nodes_candidates.csv",
            "data/processed/waterway_research.csv",
        )
        with p.workspace(p.ROOT) as target, p.workspace(p.ROOT) as generated:
            p.copy_inputs(p.ROOT, target)
            p.copy_inputs(p.ROOT, generated)
            for relative in views:
                (target / relative).unlink()
            before = {
                f.relative_to(target).as_posix(): p.digest(f)
                for f in target.rglob("*")
                if f.is_file()
            }
            p.verify_sources(generated)
            p.rebuild(generated)
            with self.assertRaisesRegex(ValueError, "Missing generated outputs"):
                p.publish(target, generated, repair=False)
            self.assertTrue(all(not (target / rel).exists() for rel in views))
            created = p.publish(target, generated, repair=True)
            self.assertTrue(set(views) <= set(created))
            for relative in views:
                self.assertTrue(p.equivalent(target / relative, p.ROOT / relative))
            for relative, digest in before.items():
                self.assertEqual(p.digest(target / relative), digest, relative)
            first = {rel: p.digest(generated / rel) for rel in p.OUTPUTS}
            p.rebuild(generated)
            self.assertEqual(
                first, {rel: p.digest(generated / rel) for rel in p.OUTPUTS}
            )

    def test_corrupt_evidence_aborts_before_generating_views(self):
        with p.workspace(p.ROOT) as stage:
            p.copy_inputs(p.ROOT, stage)
            view = stage / "data/processed/nodes_candidates.csv"
            view.unlink()
            record = p.json.loads(
                (stage / "data/geospatial/fetch_manifest.json").read_text()
            )["requests"][0]
            evidence = stage / record["evidence_file"]
            evidence.write_bytes(evidence.read_bytes() + b"corruption")
            before = (stage / "data/geospatial/fetch_manifest.json").read_bytes()
            with self.assertRaisesRegex(ValueError, "Evidence hash mismatch"):
                p.verify_sources(stage)
            self.assertFalse(view.exists())
            self.assertEqual(
                (stage / "data/geospatial/fetch_manifest.json").read_bytes(), before
            )

    def test_differing_existing_csv_is_never_overwritten(self):
        with p.workspace(p.ROOT) as target, p.workspace(p.ROOT) as generated:
            # Both CSVs are existing real project artifacts, with different schemas.
            relative = p.OUTPUTS[0]
            a, b = target / relative, generated / relative
            a.parent.mkdir(parents=True)
            b.parent.mkdir(parents=True)
            a.write_bytes((p.ROOT / relative).read_bytes())
            b.write_bytes((p.ROOT / "data/processed/nodes_candidates.csv").read_bytes())
            before = a.read_bytes()
            with self.assertRaisesRegex(ValueError, "Existing output differs"):
                p.publish(target, generated, repair=True)
            self.assertEqual(a.read_bytes(), before)


if __name__ == "__main__":
    unittest.main()
