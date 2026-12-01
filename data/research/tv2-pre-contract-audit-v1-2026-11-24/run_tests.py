"""Run unchanged baseline suites separately from the new ROAD ACCESS suite."""

import io
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = Path(__file__).resolve().parent


def leaves(suite):
    for item in suite:
        if isinstance(item, unittest.TestSuite):
            yield from leaves(item)
        else:
            yield item


def main():
    group = sys.argv[1]
    selected = []
    for filename in sorted((ROOT / "data/tests").glob("test_*.py")):
        if (filename.name == "test_road_access.py") != (group == "road"):
            continue
        selected.extend(
            leaves(
                unittest.defaultTestLoader.discover(
                    str(ROOT / "data/tests"), pattern=filename.name
                )
            )
        )
    stream = io.StringIO()
    result = unittest.TextTestRunner(stream=stream, verbosity=2).run(
        unittest.TestSuite(selected)
    )
    (OUT / (group + "-tests.log")).write_bytes(stream.getvalue().encode("utf-8"))
    records = {
        "selected_tests": len(selected),
        "tests_run": result.testsRun,
        "failures": [
            {"id": test.id(), "traceback": trace} for test, trace in result.failures
        ],
        "errors": [
            {"id": test.id(), "traceback": trace} for test, trace in result.errors
        ],
        "success": result.wasSuccessful(),
    }
    (OUT / (group + "-tests.json")).write_bytes(
        (json.dumps(records, indent=2) + "\n").encode()
    )
    print(stream.getvalue()[-850:])
    sys.exit(0 if result.wasSuccessful() else 1)


if __name__ == "__main__":
    main()
