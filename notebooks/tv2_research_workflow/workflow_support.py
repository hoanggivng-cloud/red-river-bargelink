"""Read-only support for the TV2 notebooks; never invokes pipeline writers."""

from __future__ import annotations

import ast
import hashlib
import importlib
import io
import json
import sys
import subprocess
import zipfile
from pathlib import Path

import pandas as pd
from IPython import get_ipython
from IPython.display import Markdown, display

ROOT = next(p for p in Path(__file__).resolve().parents if (p / "data/research").is_dir())
RESEARCH = ROOT / "data/research"
VERSIONS = {
    "identity": "identity-routing-v1-2026-11-22",
    "access": "road-access-v1-2026-11-23",
    "road": "road-price-v1-2026-11-23",
    "handling": "handling-price-v1-2026-11-22",
    "barge": "barge-price-v1-2026-11-23",
    "cost": "cost-model-v1-2026-11-23",
    "time": "schedule-time-v1-2026-11-23",
    "capacity": "capacity-v1-2026-11-23",
    "recovery": "provenance-recovery-v1-2026-11-24",
    "contract": "data-contract-v1-2026-11-24",
    "dataset": "research-dataset-v1-2026-11-24",
    "proposal": "tv1-scenario-inputs-v1-2026-11-24",
    "signoff": "tv1-scenario-signoff-v1-2026-11-24",
}
BASE = RESEARCH / VERSIONS["dataset"] / "runs/base-control-approved-v1-2026-11-24"
CHECKS: list[dict] = []
READS: list[dict] = []
PACKAGE_AUDIT: list[dict] = []
pd.set_option("display.max_colwidth", 100)
pd.set_option("display.max_rows", 16)
pd.set_option("display.max_columns", 10)
if get_ipython() is not None:
    get_ipython().run_line_magic("matplotlib", "inline")


def path(group, name):
    return RESEARCH / VERSIONS[group] / name


def sha(body):
    return hashlib.sha256(body).hexdigest()


def file_sha(filename):
    with Path(filename).open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def json_file(filename):
    return json.loads(Path(filename).read_text(encoding="utf-8-sig"))


def authenticated_package_bytes(filename, expected):
    """Accept EOL recovery only if it reproduces the immutable expected digest."""
    body = filename.read_bytes()
    observed = sha(body)
    if observed == expected:
        return body
    # No semantic edit, source write, or expected-hash update is permitted.
    candidate = body.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
    if sha(candidate) != expected:
        raise ValueError("Package mismatch not recoverable by exact EOL proof: " + str(filename))
    record = {"file": filename.relative_to(ROOT).as_posix(), "workspace_sha256": observed,
              "historical_sha256": expected, "workspace_status": "DIFFERENT",
              "read_view": "EXACT_HASH_EOL_RECOVERY_IN_MEMORY"}
    if record not in PACKAGE_AUDIT:
        PACKAGE_AUDIT.append(record)
        display(pd.DataFrame([record]))
    return candidate


def historical_git_bytes(filename, expected):
    """Read the recorded dataset commit, accepting only the pinned source digest."""
    revision = json_file(path("dataset", "manifest.json"))["head"]
    key = filename.relative_to(ROOT).as_posix()
    body = subprocess.check_output(["git", "show", revision + ":" + key], cwd=ROOT)
    if sha(body) != expected:
        raise ValueError("Historical Git blob does not match frozen source: " + key)
    record = {"file": key, "workspace_sha256": file_sha(filename), "historical_sha256": expected,
              "workspace_status": "DIFFERENT", "read_view": "HISTORICAL_GIT_BLOB_EXACT_HASH", "commit": revision}
    if record not in PACKAGE_AUDIT:
        PACKAGE_AUDIT.append(record)
        display(pd.DataFrame([record]))
    return body


class FrozenSources:
    """Same archive selection as data_contract.Snapshot, without requiring TV1."""

    def __init__(self):
        recovery = path("recovery", "manifest.json")
        for name, expected in json_file(recovery)["package_sha256"].items():
            authenticated_package_bytes(recovery.parent / name, expected)
        inventories = json_file(path("recovery", "recovery_inventory.json"))
        inventories += json_file(path("recovery", "additional_recovery_inventory.json"))
        self.recovered = {r["file"]: r["historical_sha256"] for r in inventories}
        with zipfile.ZipFile(path("recovery", "recovered_originals.zip")) as archive:
            self.members = {name: archive.read(name) for name in self.recovered}
        for name, body in self.members.items():
            if sha(body) != self.recovered[name]:
                raise ValueError("Recovered member changed: " + name)
        self.protected = json_file(path("access", "protected_inputs.json"))
        self.access = json_file(path("access", "manifest.json"))
        audit = json_file(RESEARCH / "tv2-pre-contract-audit-v1-2026-11-24/manifest.json")
        anchor = "data/research/road-access-v1-2026-11-23/manifest.json"
        if file_sha(ROOT / anchor) != audit["road_inputs_sha256"][anchor]:
            raise ValueError("ROAD ACCESS anchor changed")

    def read(self, filename):
        filename = Path(filename)
        key = filename.relative_to(ROOT).as_posix()
        if key in self.members:
            body, expected, origin = self.members[key], self.recovered[key], "RECOVERED_ZIP"
        elif filename.parent == path("access", "") or path("access", "") in filename.parents:
            body = filename.read_bytes()
            expected = self.access["output_sha256"][filename.relative_to(path("access", "")).as_posix()]
            origin = "ROAD_ACCESS_PINNED_VERSION"
        elif key in self.protected:
            body, expected, origin = filename.read_bytes(), self.protected[key], "UNCHANGED_FROZEN_SOURCE"
        else:
            manifest_file = filename.parent / "manifest.json"
            anchor = json_file(BASE / "manifest.json")["sha256"]
            manifest_key = manifest_file.relative_to(ROOT).as_posix()
            if manifest_key not in anchor or file_sha(manifest_file) != anchor[manifest_key]:
                raise ValueError("No pinned authority for source: " + key)
            manifest = json_file(manifest_file)
            expected = (manifest.get("package_sha256", {}).get(filename.name)
                        or manifest.get("output_sha256", {}).get(filename.name)
                        or manifest.get("sha256", {}).get(key))
            if not expected:
                raise ValueError("File not in pinned manifest: " + key)
            body = authenticated_package_bytes(filename, expected)
            origin = "BASE_PINNED_PACKAGE"
        if sha(body) != expected:
            body = historical_git_bytes(filename, expected)
            origin = "HISTORICAL_GIT_BLOB_EXACT_HASH"
        READS.append({"file": key, "origin": origin, "sha256": expected})
        return body


FROZEN = None


def frozen():
    global FROZEN
    if FROZEN is None:
        FROZEN = FrozenSources()
    return FROZEN


def rows(group, name, *, archived=True):
    filename = path(group, name)
    body = frozen().read(filename) if archived else filename.read_bytes()
    return pd.read_csv(io.BytesIO(body), dtype=str, keep_default_na=False, encoding="utf-8-sig")


def check(label, condition, scope="Kiểm tra nội bộ; không xác nhận vận hành"):
    passed = bool(condition)
    CHECKS.append({"check": label, "result": "PASS" if passed else "FAIL", "scope": scope})
    if not passed:
        raise AssertionError(label)


def validation():
    display(pd.DataFrame(CHECKS))
    print(f"Đã thực thi {len(CHECKS)} kiểm tra; PASS={sum(x['result'] == 'PASS' for x in CHECKS)}")
    print("TV2_CHECKS_JSON:" + json.dumps(CHECKS, ensure_ascii=True))


def profile(frame, label):
    """Expose the entire column inventory without printing the entire dataset."""
    print(f"{label}: shape={frame.shape}; duplicate_records={frame.duplicated().sum()}")
    display(pd.DataFrame({"dtype": frame.dtypes.astype(str), "missing_or_blank": frame.replace("", pd.NA).isna().sum()}))
    print("Cột:", list(frame.columns))
    display(frame.head(3))
    numeric = frame.apply(lambda s: pd.to_numeric(s.replace("", pd.NA), errors="coerce"))
    numeric = numeric.dropna(axis=1, how="all")
    if not numeric.empty:
        display(numeric.describe().T)
    print("dtype object/string được giữ để bảo toàn ID và ô trống; chỉ ép kiểu ở phép tính có đơn vị.")


def input_table(files, purpose):
    records = []
    for group, name in files:
        filename = path(group, name)
        frame = rows(group, name)
        source_name = next((n for n in ("sources.csv", "source_documents.csv", "source_registry.csv") if path(group, n).exists()), None)
        status_cols = [c for c in frame if any(t in c for t in ("status", "verification", "approved", "logistics_ready"))]
        records.append({
            "file": filename.relative_to(ROOT).as_posix(), "format": "CSV",
            "source_metadata": f"{VERSIONS[group]}/{source_name}" if source_name else f"{VERSIONS[group]}/manifest.json",
            "collection_time": "Theo accessed_at trong nguồn; không dùng mtime hoặc ngày chạy notebook",
            "records": len(frame), "columns": "; ".join(frame.columns),
            "verification": {c: frame[c].value_counts().to_dict() for c in status_cols},
            "purpose": purpose,
        })
    display(pd.DataFrame(records).T)
    return records


def source_metadata(group):
    for name in ("sources.csv", "source_documents.csv", "source_registry.csv"):
        if path(group, name).exists():
            data = rows(group, name)
            columns = [c for c in data if c in ("doc_id", "source_id", "source_url", "accessed_at", "published_at", "effective_at", "effective_until", "evidence_file", "status", "confidence_level", "quote", "evidence_kind", "retrieval_method")]
            display(data[columns].head(8))
            return data
    return pd.DataFrame()


def implementation(module_name, *names):
    """Link exact producer and display a bounded, real source excerpt."""
    module = importlib.import_module(module_name)
    source = Path(module.__file__)
    tree = ast.parse(source.read_text(encoding="utf-8-sig"))
    lines = source.read_text(encoding="utf-8-sig").splitlines()
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.ClassDef)) and node.name in names:
            relative = source.relative_to(ROOT).as_posix()
            display(Markdown(f"Implementation: `{relative}:{node.lineno}` — `{node.name}`; SHA-256 `{file_sha(source)}`"))
            print("\n".join(lines[node.lineno - 1:min(node.end_lineno, node.lineno + 30)]))
    return module


def lineage():
    display(pd.DataFrame(READS).drop_duplicates().reset_index(drop=True))


def bar(frame, x, y, title, unit):
    import matplotlib.pyplot as plt

    fig, ax = plt.subplots(figsize=(8, 3.4))
    frame.plot.bar(x=x, y=y, ax=ax, rot=35, legend=False, color="#186c83")
    ax.set(title=title, xlabel=x, ylabel=unit)
    ax.grid(axis="y", alpha=.2)
    fig.tight_layout()
    display(fig)
    plt.close(fig)


for directory in (ROOT / "data", ROOT / "data/road_routing"):
    if str(directory) not in sys.path:
        sys.path.insert(0, str(directory))
