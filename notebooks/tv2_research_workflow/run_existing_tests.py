"""Run existing arithmetic/precheck tests, with explicit scope exclusions."""

import importlib.util
import io
import json
import sys
import unittest
import hashlib
from contextlib import nullcontext
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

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
    sys.path.insert(0, str(ROOT / 'services/optimizer/src'))
    reports, logs = [], []
    for index, (name, excluded) in enumerate(CONFIG):
        spec = importlib.util.spec_from_file_location('tv2_existing_suite_' + str(index), ROOT / name)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        suite = unittest.defaultTestLoader.loadTestsFromModule(module)
        tests = [t for t in flatten(suite) if t._testMethodName not in excluded]
        stream = io.StringIO()
        fixture_adapter = None
        context = nullcontext()
        if hasattr(module, 'rd'):
            # Old tests locate fixtures through a private-worktree constant. Use
            # the active fixture directory ONLY after proving all8 pinned bytes.
            # No source guard, validation result, payload or assertion is patched.
            active = ROOT / 'services/optimizer'
            lock = json.loads((ROOT / 'data/research/data-contract-v1-2026-11-24/f5_source_lock.json').read_text(encoding='utf-8'))
            pins = {Path(name).name: expected for name, expected in lock['sha256'].items() if '/tests/fixtures/f5/' in name}
            actual_files = {p.name: p for p in (active / 'tests/fixtures/f5').glob('*.json')}
            if set(actual_files) != set(pins) or any(hashlib.sha256(actual_files[name].read_bytes()).hexdigest() != expected for name, expected in pins.items()):
                raise ValueError('Active fixtures do not exactly match the frozen test inputs')
            fixture_adapter = {'scope': 'TEST_ONLY_FIXTURE_LOOKUP', 'active_root': active.relative_to(ROOT).as_posix(), 'exact_hashes': pins, 'validation_or_source_guard_patch': False}
            context = patch.object(module.rd.dc, 'TV1', active)
        with context:
            result = unittest.TextTestRunner(stream=stream, verbosity=2).run(unittest.TestSuite(tests))
        logs.append(name + '\n' + stream.getvalue())
        reports.append({'suite': name, 'selected': [t.id() for t in tests], 'not_run': sorted(excluded),
                        'not_run_reason': 'Explicit full-producer reproduction not selected; no fresh network/graph/exporter run. Do not count excluded tests as PASS.',
                        'tests_run': result.testsRun, 'failures': len(result.failures), 'errors': len(result.errors),
                        'success': result.wasSuccessful(), 'fixture_adapter': fixture_adapter})
        print(name, result.testsRun, result.wasSuccessful())
    from verify_notebooks import latest_report
    output=latest_report().parent
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    (output / ('existing-tests-' + stamp + '.log')).write_text('\n'.join(logs), encoding='utf-8')
    result_file = output / ('existing-tests-' + stamp + '.json')
    result_file.write_text(json.dumps(reports, indent=2) + '\n', encoding='utf-8')
    (output / 'existing-tests-latest.json').write_text(json.dumps({'result': result_file.relative_to(ROOT).as_posix()}) + '\n', encoding='utf-8')
    if not all(r['success'] for r in reports):
        raise SystemExit(1)


if __name__ == '__main__':
    main()
