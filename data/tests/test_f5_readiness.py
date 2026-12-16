"""Readiness audit rejects unmapped contracts and never rewrites its inputs."""

import hashlib
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import audit_f5_readiness as audit


@unittest.skipUnless(
    (
        audit.DEFAULT_TV1 / "services/optimizer/src/bargelink_optimizer/f5_models.py"
    ).is_file(),
    "Requires separate TV1 checkout; not part of the TV2 branch",
)
class F5ReadinessTests(unittest.TestCase):
    def test_reproducible_and_preserves_input_bytes(self):
        inputs = [
            audit.ROOT / "data" / name
            for name in (
                "source_registry.csv",
                "param_catalog.csv",
                "data_gaps.csv",
                "processed/nodes_candidates.csv",
                "processed/routes.csv",
            )
        ]
        before = {p: hashlib.sha256(p.read_bytes()).hexdigest() for p in inputs}
        first = audit.render(audit.DEFAULT_TV1)
        self.assertEqual(first, audit.render(audit.DEFAULT_TV1))
        self.assertEqual(
            before, {p: hashlib.sha256(p.read_bytes()).hexdigest() for p in inputs}
        )
        self.assertTrue(all(p.parent == audit.ROOT / "data/validation" for p in first))

    def test_new_contract_field_requires_review(self):
        original = audit.schema_fields

        def changed_schema(path, wanted):
            fields = original(path, wanted)
            if path.name == "f5_models.py":
                fields["F5Input.unreviewed_field"] = {
                    "type": "int",
                    "definition": "test",
                }
            return fields

        with (
            patch.object(audit, "schema_fields", side_effect=changed_schema),
            self.assertRaisesRegex(ValueError, "Schema drift.*unreviewed_field"),
        ):
            audit.render(audit.DEFAULT_TV1)

    def test_removed_contract_field_requires_review(self):
        original = audit.schema_fields

        def changed_schema(path, wanted):
            fields = original(path, wanted)
            fields.pop("Trip.capacity_teu", None)
            return fields

        with (
            patch.object(audit, "schema_fields", side_effect=changed_schema),
            self.assertRaisesRegex(ValueError, "Schema drift.*Trip.capacity_teu"),
        ):
            audit.render(audit.DEFAULT_TV1)


if __name__ == "__main__":
    unittest.main()
