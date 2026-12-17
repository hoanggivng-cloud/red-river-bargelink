import importlib.util
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

NATIVE_PYTHON = str(Path(sys.prefix) / 'Resources/Python.app/Contents/MacOS/Python') if (Path(sys.prefix) / 'Resources/Python.app/Contents/MacOS/Python').exists() else sys.executable

spec = importlib.util.spec_from_file_location('app_control', Path(__file__).parents[1] / 'rbac-app-control.py')
control = importlib.util.module_from_spec(spec)
spec.loader.exec_module(control)


def free_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


class AppControlTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='rbac-app-control-test-')
        self.root = Path(self.tmp.name)
        self.config_file = self.root / 'control.json'
        env = self.root / 'environment.json'
        env.write_text(json.dumps(dict(os.environ)))
        env.chmod(0o600)
        self.config = {'version': 'rbac-app-control.v1', 'purpose': 'disposable-rehearsal', 'approvalReference': 'unit fixture ONLY', 'repo': str(self.root), 'sourceSha': 'a' * 40, 'artifacts': {'fixture': 'b' * 64}, 'environmentFile': str(env), 'apps': {name: {'port': port, 'argv': [NATIVE_PYTHON, '-m', 'http.server', str(port), '--bind', '127.0.0.1'], 'cwd': str(self.root), 'healthPath': '/', 'requireDependencies': False} for name, port in [('frontend', free_port()), ('backend', free_port())]}}
        self.write()

    def write(self):
        self.config_file.write_text(json.dumps(self.config))
        self.config_file.chmod(0o600)

    def tearDown(self):
        state_file = self.config_file.with_suffix('.state.json')
        if state_file.exists():
            for record in json.loads(state_file.read_text()).values():
                try:
                    if control.identity(record['pid']) == record:
                        os.kill(record['pid'], 15)
                except (ProcessLookupError, subprocess.CalledProcessError):
                    pass
        self.tmp.cleanup()

    def test_explicit_apply_and_private_config(self):
        with self.assertRaises(RuntimeError):
            control.control(self.config_file, 'start')
        self.config_file.chmod(0o644)
        with self.assertRaises(RuntimeError):
            control.control(self.config_file, 'status')

    def test_preserved_ports_and_acceptance_confirmation(self):
        self.config['apps']['frontend']['port'] = 5196
        self.write()
        with self.assertRaises(RuntimeError):
            control.control(self.config_file, 'status')
        self.config['purpose'] = 'acceptance-5196'
        self.config['apps']['backend']['port'] = 3357
        self.write()
        with patch.dict(os.environ, {'RBAC_APP_CONTROL_CONFIRMATION': ''}):
            with self.assertRaises(RuntimeError):
                control.control(self.config_file, 'status')

    def test_two_app_stop_restart_preserves_unrelated_listener(self):
        port = free_port()
        peer = subprocess.Popen([NATIVE_PYTHON, '-m', 'http.server', str(port), '--bind', '127.0.0.1'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            # OS lifecycle unit test; real clean-SHA/artifact gate is separately tested and exercised in rehearsal.
            with patch.object(control, 'assert_source'):
                started = control.control(self.config_file, 'start', True)
                self.assertEqual(set(started['started']), {'frontend', 'backend'})
                control.control(self.config_file, 'capture', True)
                control.control(self.config_file, 'stop', True)
                self.assertIsNone(peer.poll())
                control.control(self.config_file, 'start', True)
                control.control(self.config_file, 'stop', True)
                self.assertIsNone(peer.poll())
        finally:
            peer.terminate()
            peer.wait(timeout=5)

    def test_pid_identity_drift_refuses_both_signals(self):
        with patch.object(control, 'assert_source'):
            started = control.control(self.config_file, 'start', True)
        state_file = self.config_file.with_suffix('.state.json')
        state = json.loads(state_file.read_text())
        original = json.loads(state_file.read_text())
        state['backend']['born'] = 'different process'
        control.save(state_file, state)
        try:
            with self.assertRaises(RuntimeError):
                control.control(self.config_file, 'stop', True)
            for pid in started['started'].values():
                os.kill(pid, 0)
        finally:
            control.save(state_file, original)
            control.control(self.config_file, 'stop', True)

    def test_startup_failure_removes_only_own_new_children(self):
        self.config['apps']['backend']['argv'] = [NATIVE_PYTHON, '-c', 'raise SystemExit(1)']
        self.write()
        with patch.object(control, 'assert_source'):
            with self.assertRaises(RuntimeError):
                control.control(self.config_file, 'start', True)
        for app in self.config['apps'].values():
            self.assertEqual(control.listeners(app['port']), [])

    def test_source_sha_and_dirty_tree_are_checked(self):
        c = {'repo': str(self.root), 'sourceSha': 'a' * 40, 'artifacts': {'fixture': 'b' * 64}}
        with patch.object(control.subprocess, 'check_output', side_effect=['wrong\n', '']):
            with self.assertRaises(RuntimeError):
                control.assert_source(c)
        with patch.object(control.subprocess, 'check_output', side_effect=['a' * 40, ' M source']):
            with self.assertRaises(RuntimeError):
                control.assert_source(c)


if __name__ == '__main__':
    unittest.main()
