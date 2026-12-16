"""Execute each notebook in a fresh kernel and audit protected file bytes."""

from __future__ import annotations

import argparse
import ast
import hashlib
import importlib.metadata
import json
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

import nbformat
from jupyter_client import KernelManager
from jupyter_client.kernelspec import KernelSpecManager
from nbclient import NotebookClient

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
QA = HERE / "qa"


def sha(file):
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def inventory():
    output = subprocess.check_output(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"], cwd=ROOT
    )
    names = {s.decode("utf-8") for s in output.split(b"\0") if s}
    # The other TV1 worktree is read-only context; protect its tracked/untracked files too.
    worktree = ROOT / ".cache/worktrees/f5-offline"
    if worktree.exists():
        listed = subprocess.check_output(
            ["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"], cwd=worktree
        )
        names.update(".cache/worktrees/f5-offline/" + n.decode("utf-8") for n in listed.split(b"\0") if n)
    result = {}
    for name in sorted(names):
        file = ROOT / name
        if HERE in file.parents or not file.is_file():
            continue
        result[name] = {"sha256": sha(file), "bytes": file.stat().st_size}
    return result


def write_json(name, value):
    (QA / name).write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def preservation(before, after):
    changed, memory_append = [], []
    for name, previous in before.items():
        if after.get(name) == previous:
            continue
        if name == 'PROJECT_MEMORY.md':
            body = (ROOT / name).read_bytes()
            original_hash = hashlib.sha256(body[:previous['bytes']]).hexdigest()
            if original_hash == previous['sha256'] and b'TV2 NOTEBOOK WORKFLOW' in body[previous['bytes']:]:
                memory_append.append(name)
                continue
        changed.append(name)
    added = sorted(set(after) - set(before))
    return {'protected_files': len(before), 'changed_or_missing': changed,
            'added_outside_scope': added, 'intentional_memory_append': memory_append,
            'status': 'PASS' if not changed and not added else 'FAIL'}


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--snapshot", action="store_true", help="Record before-state; refuses replacement")
    parser.add_argument("--only", help="Notebook filename prefix for debugging")
    args = parser.parse_args()
    QA.mkdir(exist_ok=True)
    baseline = QA / "protected_before.json"
    if args.snapshot:
        if baseline.exists():
            raise FileExistsError("Initial byte inventory already exists")
        write_json(baseline.name, inventory())
        print("Recorded initial protected byte inventory")
        return
    before = json.loads(baseline.read_text(encoding="utf-8"))
    # A private kernel spec avoids modifying the user's Jupyter configuration.
    kernel_dir = ROOT / ".cache/tv2-notebooks-kernels/python3"
    kernel_dir.mkdir(parents=True, exist_ok=True)
    (kernel_dir / "kernel.json").write_text(json.dumps({
        "argv": [sys.executable, "-m", "ipykernel_launcher", "-f", "{connection_file}"],
        "display_name": "Python 3.11 TV2 verification", "language": "python",
        "env": {"PYTHONDONTWRITEBYTECODE": "1", "MPLBACKEND": "Agg", "MPLCONFIGDIR": str(ROOT / ".cache/tv2-matplotlib")},
    }), encoding="utf-8")
    results = []
    for file in sorted(HERE.glob("*.ipynb")):
        if args.only and not file.name.startswith(args.only):
            continue
        print("Executing " + file.name, flush=True)
        notebook = nbformat.read(file, as_version=4)
        started = datetime.now(timezone.utc).isoformat()
        item = {"notebook": file.name, "started_at_utc": started}
        manager = None
        try:
            nbformat.validate(notebook)
            for cell in notebook.cells:
                if cell.cell_type == "code":
                    ast.parse(cell.source)
            manager = KernelManager(kernel_name="python3", kernel_spec_manager=KernelSpecManager(kernel_dirs=[str(kernel_dir.parent)]))
            client = NotebookClient(notebook, km=manager, timeout=240, resources={"metadata": {"path": str(HERE)}})
            client.execute()
            errors = [o for c in notebook.cells if c.cell_type == 'code' for o in c.outputs if o.output_type == 'error']
            if errors:
                raise ValueError("Notebook retained error output")
            nbformat.write(notebook, file)
            item.update(status="PASS", code_cells=sum(c.cell_type == 'code' for c in notebook.cells),
                        all_code_executed=all(c.execution_count is not None for c in notebook.cells if c.cell_type == 'code'))
            for cell in notebook.cells:
                for output in cell.get('outputs', []):
                    if output.output_type == 'stream':
                        found = re.search(r'TV2_CHECKS_JSON:(\[[^\n]*\])', output.text)
                        if found:
                            item['checks'] = json.loads(found.group(1))
            item['checks_executed'] = len(item.get('checks', []))
        except Exception as error:
            item.update(status="FAIL", error=str(error))
            debug = ROOT / '.cache/tv2-notebook-debug'
            debug.mkdir(parents=True, exist_ok=True)
            nbformat.write(notebook, debug / (file.stem + '.failed.ipynb'))
            print(str(error)[-2500:], flush=True)
        finally:
            if manager is not None and manager.has_kernel:
                manager.shutdown_kernel(now=True)
        item["finished_at_utc"] = datetime.now(timezone.utc).isoformat()
        results.append(item)
        write_json("execution.partial.json", results)
    after = inventory()
    integrity = preservation(before, after)
    write_json("integrity.json", integrity)
    report = {"python": sys.version, "executable_relative": Path(sys.executable).relative_to(ROOT).as_posix(),
              "dependencies": {n: importlib.metadata.version(n) for n in ('pandas', 'matplotlib', 'nbformat', 'nbclient', 'ipykernel', 'pydantic', 'jsonschema')},
              "execution": results, "integrity": integrity,
              "notebook_total_bytes": sum(p.stat().st_size for p in HERE.glob('*.ipynb')),
              "scope": "Notebook execution and local arithmetic/provenance, no network/solver/graph rebuild"}
    write_json("verification.json" if not args.only else "verification-debug.json", report)
    print(json.dumps({"execution": [(r['notebook'], r['status']) for r in results], "integrity": integrity}, ensure_ascii=True), flush=True)
    if integrity['status'] != 'PASS' or any(r['status'] != 'PASS' for r in results):
        raise SystemExit(1)


if __name__ == '__main__':
    main()
