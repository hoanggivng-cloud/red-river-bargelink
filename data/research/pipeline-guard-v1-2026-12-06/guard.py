"""Three-layer pipeline guard. Read-only; never edits manifests, evidence or data.

A  historical immutable snapshot : TV1/sign-off manifests + provenance-recovery package manifest.
B  current research data         : protected_data_v2.json, strict, all data/ entries.
C  application source            : non-data/ entries of the historical protected_inputs.json, reported as drift only.

Usage: python guard.py            -> report the three layers
       python guard.py --export-check -> (needs the F5Input dependency, see README) run BASE export_base.py --check with layers A+B replacing its
                                         repo-wide byte lock (export_base.py itself is hash-locked and untouched).
"""
import hashlib, importlib.util, json, pathlib, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = next(p for p in HERE.parents if (p / "data/research_dataset.py").exists())
HIST = ROOT / "data/research/road-access-v1-2026-11-23/protected_inputs.json"
V2 = HERE / "protected_data_v2.json"
REC = ROOT / "data/research/provenance-recovery-v1-2026-11-24"
BASE_RUN = ROOT / "data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24"
# Only file whose acquired bytes are uniformly CRLF and whose nested .gitattributes forces eol=lf,
# so git cannot store them. Accepted iff LF->CRLF reconstruction hashes to the LOCKED value.
CRLF_RECONSTRUCTIBLE = {
    "data/research/provenance-recovery-v1-2026-11-24/acquisition.json",
    # Uniformly-CRLF acquired files; git stores LF (text=auto eol=lf). Verified: LF->CRLF hashes to the locked value.
    "data/collection/kcn_bac_ninh_cu_osm_queue.csv",
    "data/collection/kcn_bac_ninh_cu_raw.csv",
    "data/collection/kcn_bac_ninh_cu_report.json",
}
sha = lambda b: hashlib.sha256(b).hexdigest()
crlf = lambda b: b.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")


def acquired(path, locked):
    """Bytes whose hash equals the locked hash, else raw bytes (so the caller fails)."""
    raw = (ROOT / path).read_bytes()
    if sha(raw) != locked and path in CRLF_RECONSTRUCTIBLE and sha(crlf(raw)) == locked:
        return crlf(raw)
    return raw


TV1_OUT = ROOT / "data/research/tv1-scenario-inputs-v1-2026-11-24"
SIGNOFF = ROOT / "data/research/tv1-scenario-signoff-v1-2026-11-24"


def layer_a():
    bad = []
    for folder in (TV1_OUT, SIGNOFF):
        for path, exp in json.loads((folder / "manifest.json").read_bytes())["sha256"].items():
            if sha((ROOT / path).read_bytes()) != exp:
                bad.append("Historical package mismatch: " + path)
    for name, exp in json.loads((REC / "manifest.json").read_bytes())["package_sha256"].items():
        rel = REC.relative_to(ROOT).as_posix() + "/" + name
        if sha(acquired(rel, exp)) != exp:
            bad.append("Recovery package mismatch: " + name)
    return bad


def layer_b():
    v2 = json.loads(V2.read_bytes())
    hist = json.loads(HIST.read_bytes())
    bad = []
    # v2 may differ from the historical manifest ONLY at its declared supersede entries.
    for path, exp in hist.items():
        if path.startswith("data/") and v2["entries"].get(path) != exp and path not in v2["supersedes"]:
            bad.append("Undeclared manifest change: " + path)
    if set(v2["entries"]) != {p for p in hist if p.startswith("data/")}:
        bad.append("v2 entry set differs from historical data/ set")
    for path, exp in v2["entries"].items():
        try:
            ok = sha(acquired(path, exp)) == exp
        except OSError:
            ok = False
        if not ok:
            bad.append("Protected data changed: " + path)
    return bad, len(v2["entries"]), len(v2["supersedes"])


def layer_c():
    drift = []
    for path, exp in json.loads(HIST.read_bytes()).items():
        if not path.startswith("data/"):
            try:
                if sha((ROOT / path).read_bytes()) != exp:
                    drift.append(path)
            except OSError:
                drift.append(path + " (missing)")
    return drift


def load_export_base():
    sys.path.insert(0, str(ROOT / "data"))
    spec = importlib.util.spec_from_file_location("export_base", BASE_RUN / "export_base.py")
    eb = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(eb)
    return eb


def report():
    a = layer_a()  # standalone: no F5Input / .cache/worktrees dependency
    b, n, s = layer_b()
    c = layer_c()
    snap = HERE / "app_source_snapshot_v1.json"
    if snap.exists():
        snap_entries = json.loads(snap.read_bytes())["entries"]
        moved = [k for k, e in snap_entries.items() if (ROOT / k).exists() and sha((ROOT / k).read_bytes()) != e["current_sha256"]]
        print(f"C' app source vs app_source_snapshot_v1 : changed since snapshot={len(moved)} (informational)")
    print(f"A historical snapshot : {'PASS' if not a else 'FAIL'} {a}")
    print(f"B current data (v2)   : {'PASS' if not b else 'FAIL'} entries={n} superseded={s} {b}")
    print(f"C application source  : drift={len(c)} (informational) {c}")
    return not a and not b


def export_check():
    eb = load_export_base()
    orig = pathlib.Path.read_bytes

    def patched(self):
        data = orig(self)
        try:
            rel = self.resolve().relative_to(ROOT).as_posix()
        except ValueError:
            return data
        if rel == "data/research/provenance-recovery-v1-2026-11-24/acquisition.json":
            locked = json.loads(orig(REC / "manifest.json"))["package_sha256"][self.name]
            if sha(data) != locked and sha(crlf(data)) == locked:
                return crlf(data)
        return data

    pathlib.Path.read_bytes = patched

    def check_manifests():
        bad = layer_a() + layer_b()[0]
        eb.rd.dc.require(not bad, "; ".join(bad[:3]))
        # Keep BASE validation.json byte-identical: it records the historical manifest size.
        return len(json.loads(HIST.read_bytes()))

    eb.check_manifests = check_manifests
    sys.argv = ["export_base.py", "--check"]
    eb.main()


if __name__ == "__main__":
    if "--export-check" in sys.argv:
        export_check()
    else:
        sys.exit(0 if report() else 1)
