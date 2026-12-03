"""Run existing arithmetic/precheck tests, with explicit scope exclusions."""

import importlib.util
import io
import json
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
CONFIG = [
    ('data/tests/test_schedule_time.py', {'test_full_reproduction_and_coverage'}),
    ('data/tests/test_capacity.py', {'test_reproduce_outputs_and_old_inputs'}),
    ('data/research/research-dataset-v1-2026-11-24/tests/test_research_dataset.py',
     {'test_sources_use_frozen_package_and_keep_32_missing', 'test_reproducible_blocked_artifacts'}),
]


def flatten(suite):
    for test in suite:
        if isinstance(test, unittest.TestSuite):
            yield from flatten(test)
        else:
            yield test


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(ROOT / 'data'))
    reports, logs = [], []
    for index, (name, excluded) in enumerate(CONFIG):
        spec = importlib.util.spec_from_file_location('tv2_existing_suite_' + str(index), ROOT / name)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        suite = unittest.defaultTestLoader.loadTestsFromModule(module)
        tests = [t for t in flatten(suite) if t._testMethodName not in excluded]
        stream = io.StringIO()
        result = unittest.TextTestRunner(stream=stream, verbosity=2).run(unittest.TestSuite(tests))
        logs.append(name + '\n' + stream.getvalue())
        reports.append({'suite': name, 'selected': [t.id() for t in tests], 'not_run': sorted(excluded),
                        'not_run_reason': 'Full original-root reproduction is outside snapshot arithmetic checks and remains blocked by preserved source drift',
                        'tests_run': result.testsRun, 'failures': len(result.failures), 'errors': len(result.errors),
                        'success': result.wasSuccessful()})
        print(name, result.testsRun, result.wasSuccessful())
    (HERE / 'qa/existing-tests.log').write_text('\n'.join(logs), encoding='utf-8')
    (HERE / 'qa/existing-tests.json').write_text(json.dumps(reports, indent=2) + '\n', encoding='utf-8')
    if not all(r['success'] for r in reports):
        raise SystemExit(1)


if __name__ == '__main__':
    main()
