#!/usr/bin/env python3
"""App-only controller. Private operator configuration; no Git/DB/Docker operations."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import signal
import socket
import subprocess
import time
import urllib.request


def private_json(path):
    path = Path(path)
    st = path.lstat()
    if path.is_symlink() or not path.is_file() or st.st_uid != os.getuid() or st.st_mode & 0o077:
        raise RuntimeError('Private owner-only regular configuration required')
    return json.loads(path.read_text())


def identity(pid):
    command = subprocess.check_output(['ps', '-p', str(pid), '-o', 'command='], text=True).strip()
    born = subprocess.check_output(['ps', '-p', str(pid), '-o', 'lstart='], text=True).strip()
    cwd = subprocess.check_output(['lsof', '-a', '-p', str(pid), '-d', 'cwd', '-Fn'], text=True)
    directory = next(line[1:] for line in cwd.splitlines() if line.startswith('n'))
    return {'pid': pid, 'command': command, 'born': born, 'cwd': str(Path(directory).resolve())}


def listeners(port):
    result = subprocess.run(['lsof', '-tiTCP:' + str(port), '-sTCP:LISTEN'], text=True, capture_output=True)
    return sorted(set(int(pid) for pid in result.stdout.split()))


def checked_config(path):
    c = private_json(path)
    if c.get('version') != 'rbac-app-control.v1' or set(c['apps']) != {'frontend', 'backend'}:
        raise RuntimeError('Exactly frontend/backend required')
    ports = {a['port'] for a in c['apps'].values()}
    if c['purpose'] == 'acceptance-5196':
        if c['apps']['frontend']['port'] != 5196 or c['apps']['backend']['port'] != 3357 or os.environ.get('RBAC_APP_CONTROL_CONFIRMATION') != 'SEPARATELY_APPROVED_5196_APP_MAINTENANCE':
            raise RuntimeError('Separate acceptance maintenance authorization required')
    elif c['purpose'] == 'disposable-rehearsal':
        if ports & {5195, 3355, 5196, 3357, 5197, 3358, 18591, 18592, 55449, 55451}:
            raise RuntimeError('Preserved port denied')
    else:
        raise RuntimeError('Unknown purpose')
    if not c.get('approvalReference') or len(ports) != 2:
        raise RuntimeError('Approval reference and distinct ports required')
    return c


def assert_source(c):
    sha = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=c['repo'], text=True).strip()
    dirty = subprocess.check_output(['git', 'status', '--porcelain', '--untracked-files=all'], cwd=c['repo'], text=True).strip()
    if sha != c['sourceSha'] or dirty:
        raise RuntimeError('Clean intended source SHA required before start')
    if not c.get('artifacts'):
        raise RuntimeError('Reviewed build artifact hashes required')
    for name, digest in c['artifacts'].items():
        path = (Path(c['repo']) / name).resolve()
        if not path.is_relative_to(Path(c['repo']).resolve()) or hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise RuntimeError('Build artifact mismatch')


def check_owned(app, record):
    actual = identity(record['pid'])
    if actual != record or actual['cwd'] != str(Path(app['cwd']).resolve()) or actual['command'] != ' '.join(app['argv']):
        raise RuntimeError('Process identity drift; refusing signal')


def save(path, value):
    # State itself contains no secrets. Refuse following a caller-controlled symlink.
    target = Path(path)
    if target.is_symlink():
        raise RuntimeError('Symlink state denied')
    with target.open('w') as f:
        os.fchmod(f.fileno(), 0o600)
        json.dump(value, f)


def control(config_file, action, apply=False):
    c = checked_config(config_file)
    state_path = Path(config_file).with_suffix('.state.json')
    if action == 'status':
        return {name: listeners(app['port']) for name, app in c['apps'].items()}
    if not apply:
        raise RuntimeError('Explicit --apply required for process/state operations')
    if action == 'capture':
        state = {}
        for name, app in c['apps'].items():
            pids = listeners(app['port'])
            if len(pids) != 1:
                raise RuntimeError('Exactly one expected listener required')
            record = identity(pids[0])
            check_owned(app, record)
            state[name] = record
        save(state_path, state)
        return {'captured': sorted(state)}
    if action == 'stop':
        state = private_json(state_path)
        # Preflight BOTH identities before signalling either one.
        for name, record in state.items():
            check_owned(c['apps'][name], record)
            if listeners(c['apps'][name]['port']) != [record['pid']]:
                raise RuntimeError('Unexpected listener; refusing signal')
        for record in state.values():
            os.kill(record['pid'], signal.SIGTERM)
        for _ in range(100):
            if all(not listeners(a['port']) for a in c['apps'].values()):
                return {'stopped': sorted(state)}
            time.sleep(0.1)
        raise RuntimeError('Graceful stop timed out; no SIGKILL or broad process kill')
    if action != 'start':
        raise RuntimeError('Unsupported action')
    assert_source(c)
    for app in c['apps'].values():
        with socket.socket() as s:
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            s.bind(('127.0.0.1', app['port']))
        if listeners(app['port']):
            raise RuntimeError('Port occupied')
    env = private_json(c['environmentFile'])
    # Fixed loopback origin and explicit app argv are operator-reviewed, never request input.
    state, started = {}, []
    try:
        for name, app in c['apps'].items():
            with open(Path(config_file).with_suffix('.' + name + '.log'), 'a') as log:
                os.fchmod(log.fileno(), 0o600)
                process = subprocess.Popen(app['argv'], cwd=app['cwd'], env={**env, **app.get('environment', {})}, stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True)
            started.append(process)
            state[name] = identity(process.pid)
        for name, app in c['apps'].items():
            for _ in range(100):
                if any(proc.poll() is not None for proc in started):
                    raise RuntimeError('Application exited during startup')
                try:
                    with urllib.request.urlopen('http://127.0.0.1:' + str(app['port']) + app['healthPath'], timeout=1) as response:
                        healthy = response.status == 200
                        if name == 'backend' and app.get('requireDependencies', True):
                            health = json.load(response)
                            healthy = healthy and health.get('status') == 'ok' and all(health.get(k) == 'up' for k in ['db', 'ocr', 'optimizer'])
                    if healthy:
                        break
                except OSError:
                    pass
                time.sleep(0.1)
            else:
                raise RuntimeError('Health deadline exceeded')
            check_owned(app, state[name])
            if listeners(app['port']) != [state[name]['pid']]:
                raise RuntimeError('Unexpected application listener')
        save(state_path, state)
        return {'started': {name: record['pid'] for name, record in state.items()}, 'sourceSha': c['sourceSha']}
    except BaseException as error:
        for process in started:
            if process.poll() is None:
                process.terminate()  # Only children created by this attempt; no old service signal.
        for process in started:
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                pass
        raise RuntimeError('Application startup failed; only newly spawned children were signalled') from error


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('config')
    parser.add_argument('action', choices=['status', 'capture', 'stop', 'start'])
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    try:
        print(json.dumps(control(args.config, args.action, args.apply)))
    except Exception:
        raise SystemExit('App control failed closed; inspect private config, identities, ports and health. No DB/Docker/Git operation performed.')
