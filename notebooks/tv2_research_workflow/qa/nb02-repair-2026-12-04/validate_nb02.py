"""Execute only NB02 in a private fresh kernel; hash protected files before/after."""

import argparse
import ast
import asyncio
import hashlib
import importlib.metadata
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

import nbformat
from jupyter_core.utils import ensure_async
from nbclient import NotebookClient

QA = Path(__file__).resolve().parent
ROOT = QA.parents[3]
NB = ROOT / "notebooks/tv2_research_workflow/02_Logistics_Locations.ipynb"
COMMON_GIT_DIR = Path(
    subprocess.check_output(
        ["git", "rev-parse", "--git-common-dir"],
        cwd=ROOT,
        text=True,
    ).strip()
)
MAIN = (ROOT / COMMON_GIT_DIR).resolve().parent
CACHE = MAIN / ".cache/tv2-nb02-validation/runtime"
VIEW = CACHE / "source-view"


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def write(name, value):
    (QA / name).write_text(
        json.dumps(value, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
        newline="\n",
    )


def inventory():
    protected = {}
    for label, base, filters in (
        ("repair_worktree", ROOT, []),
        ("main_worktree", MAIN, ["data", "notebooks"]),
        ("f5_worktree", MAIN / ".cache/worktrees/f5-offline", []),
    ):
        names = subprocess.check_output(
            [
                "git",
                "ls-files",
                "--cached",
                "--others",
                "--exclude-standard",
                "-z",
                "--",
                *filters,
            ],
            cwd=base,
        )
        for name in names.split(b"\0"):
            if not name:
                continue
            rel = name.decode("utf-8")
            path = base / rel
            if label == "repair_worktree" and (
                path == NB
                or path.is_relative_to(QA)
                or rel
                in ("docs/audit/TV2_NB02_REPAIR_VALIDATION_v1.md", "PROJECT_MEMORY.md")
            ):
                continue
            if path.is_file():
                protected[label + ":" + rel] = sha(path)
    if VIEW.exists():
        for file in VIEW.rglob("*"):
            if file.is_file():
                protected[
                    "authenticated_input_view:" + file.relative_to(VIEW).as_posix()
                ] = sha(file)
    return protected


def prepare_view():
    """User-authorized isolated input copy; no original data or hash is edited."""
    if VIEW.exists():
        old = json.loads((QA / "input_view.json").read_bytes())
        for name, expected in old["sha256"].items():
            if sha(VIEW / name) != expected:
                raise RuntimeError("Input view changed: " + name)
        return
    names = subprocess.check_output(
        ["git", "ls-files", "-z", "--", "data"], cwd=ROOT
    ).split(b"\0")
    for name in names:
        if name:
            rel = name.decode("utf-8")
            target = VIEW / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / rel, target)
    helper = "notebooks/tv2_research_workflow/workflow_support.py"
    (VIEW / helper).parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(ROOT / helper, VIEW / helper)
    report = json.loads(
        (ROOT / "data/collection/kcn_bac_ninh_cu_report.json").read_bytes()
    )
    evidence = []
    for record in report["requests"]:
        rel = "data/collection/kcn_bac_ninh_cu_evidence/" + record["snapshot"]
        source = MAIN / rel
        if sha(source) != record["sha256"]:
            raise RuntimeError("No exact authenticated original for HTML: " + rel)
        before = sha(ROOT / rel)
        shutil.copyfile(source, VIEW / rel)
        evidence.append(
            {
                "file": rel,
                "worktree_sha256": before,
                "read_source": str(source),
                "expected_sha256": record["sha256"],
                "view_sha256": sha(VIEW / rel),
                "original_modified": False,
            }
        )
    files = {
        p.relative_to(VIEW).as_posix(): sha(p) for p in VIEW.rglob("*") if p.is_file()
    }
    write(
        "input_view.json",
        {
            "scope": "ISOLATED_AUTHENTICATED_TEST_COPY_NOT_ROOT_RECOVERY",
            "view": str(VIEW),
            "evidence": evidence,
            "sha256": files,
        },
    )


def guard_code():
    # No native security boundary is claimed. Python audit events fail closed;
    # byte inventories separately detect any unexpected change to protected files.
    return f"""
import os as _nb02_os, sys as _nb02_sys, socket as _nb02_socket
from pathlib import Path as _nb02_Path
_nb02_allowed = _nb02_Path({str(CACHE)!r}).resolve()
_nb02_readonly = _nb02_Path({str(VIEW)!r}).resolve()
_nb02_denied = []
def _nb02_allow_write(value):
    if isinstance(value, int):
        return
    path = _nb02_Path(_nb02_os.fsdecode(value)).resolve()
    if path.is_relative_to(_nb02_readonly) or not path.is_relative_to(_nb02_allowed):
        _nb02_denied.append(str(path))
        raise PermissionError('NB02_SOURCE_READ_ONLY: ' + str(path))
def _nb02_audit(event, args):
    if event == 'open':
        path, mode, flags = args
        writing = (isinstance(mode, str) and any(c in mode for c in 'wax+')) or (isinstance(flags, int) and flags & (_nb02_os.O_WRONLY | _nb02_os.O_RDWR | _nb02_os.O_CREAT | _nb02_os.O_TRUNC | _nb02_os.O_APPEND))
        if writing:
            _nb02_allow_write(path)
    elif event in ('os.remove', 'os.rmdir', 'os.mkdir', 'os.chmod', 'os.utime', 'os.truncate'):
        _nb02_allow_write(args[0])
    elif event in ('os.rename', 'os.link', 'os.symlink'):
        _nb02_allow_write(args[0]); _nb02_allow_write(args[1])
    elif event == 'socket.connect':
        address = args[1]
        if not isinstance(address, tuple) or address[0] not in ('127.0.0.1', '::1', 'localhost'):
            raise PermissionError('NB02_EXTERNAL_NETWORK_DISABLED')
    elif event == 'subprocess.Popen':
        argv = args[1]
        if not isinstance(argv, (tuple, list)) or len(argv) < 3 or _nb02_Path(str(argv[0])).stem.lower() != 'git' or argv[1] != 'show':
            raise PermissionError('NB02_SUBPROCESS_READ_ONLY_GIT_SHOW_ONLY')
_nb02_sys.addaudithook(_nb02_audit)
"""


class SafeClient(NotebookClient):
    policy_ready = False

    async def async_execute_cell(
        self, cell, cell_index, execution_count=None, store_history=True
    ):
        if cell.cell_type == "code" and not self.policy_ready:
            msg_id = await ensure_async(
                self.kc.execute(guard_code(), silent=True, store_history=False)
            )
            reply = await self.async_wait_for_reply(msg_id)
            if reply is None or reply["content"]["status"] != "ok":
                raise RuntimeError(
                    "Kernel read-only policy setup failed: " + repr(reply)
                )
            self.policy_ready = True
        return await super().async_execute_cell(
            cell, cell_index, execution_count, store_history
        )


async def execute(cwd, source):
    book = nbformat.reads(source, as_version=4)
    for cell in book.cells:
        if cell.cell_type == "code":
            cell.outputs = []
            cell.execution_count = None
            cell.metadata.pop("execution", None)
    client = SafeClient(
        book,
        timeout=180,
        kernel_name="tv2-nb02",
        allow_errors=False,
        record_timing=True,
    )
    start = time.monotonic()
    failure = None
    try:
        await client.async_execute(cwd=str(cwd))
    except Exception as error:  # noqa: BLE001 -- record kernel failures, then fail acceptance below.
        failure = {"type": type(error).__name__, "message": str(error)[-7000:]}
    nbformat.validate(book)
    code = [c for c in book.cells if c.cell_type == "code"]
    errors = [o for c in code for o in c.outputs if o.output_type == "error"]
    result = None
    for cell in code:
        for output in cell.outputs:
            if output.output_type == "stream":
                for line in output.text.splitlines():
                    if line.startswith("NB02_RESULT_JSON:"):
                        result = json.loads(line.split(":", 1)[1])
    passed = (
        failure is None
        and not errors
        and all(c.execution_count is not None for c in code)
        and result is not None
        and result["validation_passed"] == result["validation_checks"]
    )
    return book, {
        "cwd": str(cwd),
        "status": "PASS" if passed else "FAIL",
        "code_cells": len(code),
        "counts": [c.execution_count for c in code],
        "errors": len(errors),
        "result": result,
        "failure": failure,
        "elapsed_seconds": time.monotonic() - start,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--check",
        action="store_true",
        help="Check recorded hashes/outputs without executing",
    )
    args = parser.parse_args()
    if args.check:
        expected = json.loads((QA / "protected_before.json").read_bytes())
        if inventory() != expected:
            raise RuntimeError("Protected file drift")
        book = nbformat.read(NB, as_version=4)
        nbformat.validate(book)
        if any(
            o.output_type == "error"
            for c in book.cells
            if c.cell_type == "code"
            for o in c.outputs
        ):
            raise RuntimeError("Notebook contains traceback")
        validation = json.loads((QA / "execution.json").read_bytes())
        if validation["status"] != "PASS" or validation["notebook_sha256"] != sha(NB):
            raise RuntimeError("Execution evidence differs from notebook")
        print(
            "PASS recorded execution, source preservation and notebook hash; no new execution"
        )
        return
    prepare_view()
    before = inventory()
    write("protected_before.json", before)
    source = NB.read_text(encoding="utf-8")
    for cell in json.loads(source)["cells"]:
        if cell["cell_type"] == "code":
            tree = ast.parse("".join(cell["source"]))
            for node in ast.walk(tree):
                if (
                    isinstance(node, ast.Call)
                    and isinstance(node.func, ast.Attribute)
                    and node.func.attr
                    in (
                        "write_text",
                        "write_bytes",
                        "unlink",
                        "remove",
                        "rmtree",
                        "to_csv",
                        "to_json",
                        "savefig",
                    )
                ):
                    raise RuntimeError(
                        "Notebook write call needs review: " + node.func.attr
                    )
    (CACHE / "kernels/tv2-nb02").mkdir(parents=True, exist_ok=True)
    for name in ("tmp", "ipython", "matplotlib", "jupyter"):
        (CACHE / name).mkdir(exist_ok=True)
    kernel = {
        "argv": [sys.executable, "-m", "ipykernel_launcher", "-f", "{connection_file}"],
        "display_name": "Python 3.11 (TV2 Notebook 02)",
        "language": "python",
    }
    (CACHE / "kernels/tv2-nb02/kernel.json").write_text(
        json.dumps(kernel), encoding="utf-8"
    )
    os.environ.update(
        PYTHONDONTWRITEBYTECODE="1",
        JUPYTER_PATH=str(CACHE),
        JUPYTER_RUNTIME_DIR=str(CACHE / "jupyter"),
        IPYTHONDIR=str(CACHE / "ipython"),
        MPLCONFIGDIR=str(CACHE / "matplotlib"),
        TEMP=str(CACHE / "tmp"),
        TMP=str(CACHE / "tmp"),
        PROJ_NETWORK="OFF",
    )
    versions = {
        name: importlib.metadata.version(name)
        for name in (
            "pandas",
            "numpy",
            "networkx",
            "pyproj",
            "beautifulsoup4",
            "matplotlib",
            "nbformat",
            "nbclient",
            "ipykernel",
        )
    }
    write(
        "environment.json",
        {
            "python": sys.version,
            "executable": sys.executable,
            "versions": versions,
            "kernel": kernel,
            "policy": "Kernel writes only private runtime/cache; external network and subprocesses except git show blocked by Python audit hooks; hashes checked separately",
        },
    )
    results = []
    for cwd in (VIEW, VIEW / "notebooks/tv2_research_workflow"):
        book, result = asyncio.run(execute(cwd, source))
        nbformat.write(book, NB)
        results.append(result)
        if result["status"] != "PASS":
            break
    after = inventory()
    changed = [name for name in before if after.get(name) != before[name]]
    added = sorted(set(after) - set(before))
    integrity = {
        "protected_files": len(before),
        "changed": changed,
        "unexpected_added": added,
        "status": "PASS" if not changed and not added else "FAIL",
    }
    write("integrity.json", integrity)
    passed = (
        len(results) == 2
        and all(r["status"] == "PASS" for r in results)
        and integrity["status"] == "PASS"
        and results[0]["result"] == results[1]["result"]
    )
    write(
        "execution.json",
        {
            "status": "PASS" if passed else "FAIL",
            "runs": results,
            "notebook_sha256": sha(NB),
            "notebook_bytes": NB.stat().st_size,
            "no_producer_or_source_changes": integrity["status"] == "PASS",
        },
    )
    print(
        json.dumps(
            {
                "status": "PASS" if passed else "FAIL",
                "runs": results,
                "integrity": integrity,
            },
            ensure_ascii=True,
        )
    )
    if not passed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
