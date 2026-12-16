"""Three-layer pipeline guard. Read-only; never edits manifests, evidence or data.

A  historical immutable snapshot : TV1/sign-off manifests + provenance-recovery package manifest.
B  current research data         : source lock v2 (data/research/source-lock-v2-2026-12-10/source_lock_v2.json), strict, all
                                   data/ entries; it may differ from protected_data_v2.json only at its declared supersedes. Every
                                   historical protected_inputs.json snapshot is verified through data/source_lock.py (TV2-DATA-13L).
                                   Without a source lock file (synthetic test repos) protected_data_v2.json is the current lock.
   B-external                    : locked entries that Git does NOT track (e.g. road.graphml). Present+hash ok -> PASS,
                                   present+hash differs -> FAIL, absent -> NOT_VERIFIED (never PASS, never skipped).
C  application source            : non-data/ entries of the historical protected_inputs.json, reported as drift only.

Usage: python guard.py                      -> report the layers; exit 0 PASS, 1 FAIL, 2 NOT_VERIFIED, 3 BLOCKED
       python guard.py --json FILE          -> also write the machine-readable result
       python guard.py --external-root DIR  -> extra place (laid out like the repo root) to look for external artifacts;
                                               repeatable; also read from env BARGELINK_EXTERNAL_DATA_ROOT
       python guard.py --export-check       -> run BASE export_base.py --check with layers A+B replacing its repo-wide byte
                                               lock (export_base.py itself is hash-locked and untouched). Needs the repo-native
                                               F5Input facade (services/optimizer); prints BLOCKED_BY_TV1_MERGE and exits 3 if absent.
Standard library only for the report; no network, no absolute paths, no .cache/worktrees dependency.
"""
import hashlib, importlib.util, json, os, pathlib, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = next(p for p in HERE.parents if (p / "data/research_dataset.py").exists())
HIST = ROOT / "data/research/road-access-v1-2026-11-23/protected_inputs.json"
V2 = HERE / "protected_data_v2.json"
LOCK_REL = "data/research/source-lock-v2-2026-12-10/source_lock_v2.json"
LOCK = ROOT / LOCK_REL
REC = ROOT / "data/research/provenance-recovery-v1-2026-11-24"
BASE_RUN = ROOT / "data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24"
TV1_OUT = ROOT / "data/research/tv1-scenario-inputs-v1-2026-11-24"
SIGNOFF = ROOT / "data/research/tv1-scenario-signoff-v1-2026-11-24"
# Only file whose acquired bytes are uniformly CRLF and whose nested .gitattributes forces eol=lf,
# so git cannot store them. Accepted iff LF->CRLF reconstruction hashes to the LOCKED value.
CRLF_RECONSTRUCTIBLE = {
    "data/research/provenance-recovery-v1-2026-11-24/acquisition.json",
    # Uniformly-CRLF acquired files. Currently git stores them LF-normalized (text=auto eol=lf), so this reconstruction is
    # what lets them verify. PR-1b (pending team approval) proposes storing them CRLF via -text; if merged, this rule only
    # remains as a verified fallback. Verified: LF->CRLF hashes to the locked value.
    "data/collection/kcn_bac_ninh_cu_osm_queue.csv",
    "data/collection/kcn_bac_ninh_cu_raw.csv",
    "data/collection/kcn_bac_ninh_cu_report.json",
}
# Locked in protected_data_v2.json but deliberately NOT tracked by Git (size/licence; see README "External artifacts").
EXTERNAL_UNTRACKED = {"data/road_routing/evidence/road.graphml"}
EXTERNAL_ENV = "BARGELINK_EXTERNAL_DATA_ROOT"
EXTERNAL_ROOTS = []  # extra search roots, filled from --external-root / env

sha = lambda b: hashlib.sha256(b).hexdigest()
crlf = lambda b: b.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")


def configure(root, v2=None, external_roots=()):
    """Point the guard at another repo root (used by tests and by auditors running a foreign checkout)."""
    global ROOT, HIST, V2, LOCK, REC, BASE_RUN, TV1_OUT, SIGNOFF, EXTERNAL_ROOTS
    ROOT = Path(root).resolve()
    LOCK = ROOT / LOCK_REL
    HIST = ROOT / "data/research/road-access-v1-2026-11-23/protected_inputs.json"
    V2 = Path(v2).resolve() if v2 else HERE / "protected_data_v2.json"
    REC = ROOT / "data/research/provenance-recovery-v1-2026-11-24"
    BASE_RUN = ROOT / "data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24"
    TV1_OUT = ROOT / "data/research/tv1-scenario-inputs-v1-2026-11-24"
    SIGNOFF = ROOT / "data/research/tv1-scenario-signoff-v1-2026-11-24"
    EXTERNAL_ROOTS = [Path(p) for p in external_roots]


def acquired(path, locked):
    """Bytes whose hash equals the locked hash, else raw bytes (so the caller fails). Raises OSError if absent."""
    raw = (ROOT / path).read_bytes()
    if sha(raw) != locked and path in CRLF_RECONSTRUCTIBLE and sha(crlf(raw)) == locked:
        return crlf(raw)
    return raw


def layer_a():
    bad = []
    for folder in (TV1_OUT, SIGNOFF):
        for path, exp in json.loads((folder / "manifest.json").read_bytes())["sha256"].items():
            try:
                ok = sha((ROOT / path).read_bytes()) == exp
                kind = "mismatch"
            except OSError:
                ok, kind = False, "MISSING"
            if not ok:
                bad.append(f"Historical package {kind}: {path}")
    for name, exp in json.loads((REC / "manifest.json").read_bytes())["package_sha256"].items():
        rel = REC.relative_to(ROOT).as_posix() + "/" + name
        try:
            ok = sha(acquired(rel, exp)) == exp
            kind = "mismatch"
        except OSError:
            ok, kind = False, "MISSING"
        if not ok:
            bad.append(f"Recovery package {kind}: {name}")
    return bad


def _external_candidates(path):
    yield ROOT / path
    for base in list(EXTERNAL_ROOTS) + ([Path(os.environ[EXTERNAL_ENV])] if os.environ.get(EXTERNAL_ENV) else []):
        yield base / path


def layer_b_detail():
    """-> dict(changed, missing, external_missing, external_mismatch, entries, superseded, manifest_problems)."""
    v2 = json.loads(V2.read_bytes())
    hist = json.loads(HIST.read_bytes())
    current, external = dict(v2["entries"]), set(EXTERNAL_UNTRACKED)
    out = dict(changed=[], missing=[], external_missing=[], external_mismatch=[], manifest_problems=[],
               entries=len(v2["entries"]), superseded=len(v2["supersedes"]), lock="protected_data_v2",
               historical_snapshots={})
    if LOCK.is_file():
        current, external = source_lock_current(v2, out)
    # v2 may differ from the historical manifest ONLY at its declared supersede entries.
    for path, exp in hist.items():
        if path.startswith("data/") and v2["entries"].get(path) != exp and path not in v2["supersedes"]:
            out["manifest_problems"].append("Undeclared manifest change: " + path)
    if set(v2["entries"]) != {p for p in hist if p.startswith("data/")}:
        out["manifest_problems"].append("v2 entry set differs from historical data/ set")
    for path, exp in current.items():
        if path in external:
            found = [c for c in _external_candidates(path) if c.is_file()]
            if not found:
                out["external_missing"].append(path)
            elif not any(sha(c.read_bytes()) == exp for c in found):
                out["external_mismatch"].append(path)
            continue
        try:
            ok = sha(acquired(path, exp)) == exp
        except OSError:
            out["missing"].append(path)
            continue
        if not ok:
            out["changed"].append(path)
    return out


def source_lock_current(v2, out):
    """Current lock = source lock v2. Checks its derivation from protected_data_v2 and every historical snapshot."""
    lock = json.loads(LOCK.read_bytes())
    out["lock"] = "source_lock_v2"
    current = {**lock["repo_managed"], **{p: e["sha256"] for p, e in lock["external_required"].items()}}
    if lock["derived_from"]["protected_data_v2"]["sha256"] != sha(V2.read_bytes()):
        out["manifest_problems"].append("source lock v2 was derived from a different protected_data_v2.json")
    if set(current) != set(v2["entries"]):
        out["manifest_problems"].append("source lock v2 entry set differs from protected_data_v2")
    for path, exp in v2["entries"].items():
        new = current.get(path)
        s = lock["supersedes"].get(path)
        if new != exp and not (s and s["protected_data_v2_sha256"] == exp and s["sha256"] == new):
            out["manifest_problems"].append("Undeclared source lock v2 change: " + path)
    out["entries"], out["superseded"] = len(current), len(v2["supersedes"]) + len(lock["supersedes"])
    spec = importlib.util.spec_from_file_location("source_lock", ROOT / "data/source_lock.py")
    sl = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(sl)
    roots = list(EXTERNAL_ROOTS) + ([Path(os.environ[EXTERNAL_ENV])] if os.environ.get(EXTERNAL_ENV) else [])
    for rel, rec in lock["historical_locks"].items():
        try:
            snap = json.loads((ROOT / rel).read_bytes().decode("utf-8-sig"))
            same = sha((ROOT / rel).read_bytes()) == rec["sha256"]
        except OSError:
            out["manifest_problems"].append("Historical snapshot MISSING: " + rel)
            continue
        if not same:
            out["manifest_problems"].append("Historical snapshot changed: " + rel)
        r = sl.verify_entries(snap, root=ROOT, lock=lock, extra_roots=roots, label=rel)
        out["historical_snapshots"][rel] = {"status": r["status"], "entries": r["entries"], "counts": r["counts"]}
        out["manifest_problems"] += [f"{rel}: {f}" for f in r["fail"]]
    return current, set(lock["external_required"])


def layer_b():
    """Compatibility surface: (bad, entries, superseded). External-missing counts as bad (fail-closed) for export checks."""
    d = layer_b_detail()
    bad = (d["manifest_problems"] + ["Protected data changed: " + p for p in d["changed"]]
           + ["Protected data MISSING: " + p for p in d["missing"]]
           + ["External artifact changed: " + p for p in d["external_mismatch"]]
           + ["External artifact NOT_VERIFIED (absent): " + p for p in d["external_missing"]])
    return bad, d["entries"], d["superseded"]


def is_secret(path):
    name = path.rsplit("/", 1)[-1]
    return name == ".env" or (name.startswith(".env.") and not name.endswith(".example"))


def layer_c():
    drift = []
    for path, exp in json.loads(HIST.read_bytes()).items():
        if is_secret(path):
            continue  # never read or hash secrets (source lock v2: SECRET_EXCLUDED)
        if not path.startswith("data/"):
            try:
                if sha((ROOT / path).read_bytes()) != exp:
                    drift.append(path)
            except OSError:
                drift.append(path + " (missing)")
    return drift


def ensure_f5input():
    """Preload the repo-native F5Input facade so the hash-locked data_contract.py import resolves WITHOUT any worktree.

    data_contract.py (locked, unchanged) inserts a legacy worktree path and then imports
    bargelink_optimizer.f5_models.F5Input; a module already in sys.modules wins over that path. Fail-closed: if the facade is not in
    this checkout, report BLOCKED_BY_TV1_MERGE instead of falling back to a creator's worktree.
    """
    src = ROOT / "services/optimizer/src"
    if str(src) not in sys.path:
        sys.path.insert(0, str(src))
    try:
        import bargelink_optimizer.f5_models as f5_models  # noqa: F401
        return f5_models
    except ImportError as exc:
        print(
            "BLOCKED_BY_TV1_MERGE: services/optimizer/src/bargelink_optimizer/f5_models.py (F5Input facade, TV1-06J) "
            f"is not importable from this checkout ({exc}). No fallback to .cache/worktrees is attempted.",
            file=sys.stderr,
        )
        raise SystemExit(3)


def load_export_base():
    ensure_f5input()
    sys.path.insert(0, str(ROOT / "data"))
    spec = importlib.util.spec_from_file_location("export_base", BASE_RUN / "export_base.py")
    eb = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(eb)
    return eb


def evaluate():
    a = layer_a()
    d = layer_b_detail()
    c = layer_c()
    b_fail = d["manifest_problems"] + d["changed"] + d["missing"] + d["external_mismatch"]
    if a or b_fail:
        status = "FAIL"
    elif d["external_missing"]:
        status = "NOT_VERIFIED"
    else:
        status = "PASS"
    worktree_only = [x for x in c if x.startswith(".cache/")]
    return dict(status=status, layer_a=dict(status="FAIL" if a else "PASS", problems=a),
                layer_b=dict(status="FAIL" if b_fail else ("NOT_VERIFIED" if d["external_missing"] else "PASS"),
                             entries=d["entries"], superseded=d["superseded"], changed=d["changed"], missing=d["missing"],
                             external_missing=d["external_missing"], external_mismatch=d["external_mismatch"],
                             manifest_problems=d["manifest_problems"], lock=d["lock"],
                             historical_snapshots=d["historical_snapshots"]),
                layer_c=dict(status="INFORMATIONAL", drift=[x for x in c if x not in worktree_only],
                             worktree_local_not_applicable=worktree_only))


def report(json_out=None):
    r = evaluate()
    snap = HERE / "app_source_snapshot_v1.json"
    if snap.exists():
        snap_entries = json.loads(snap.read_bytes())["entries"]
        moved = [k for k, e in snap_entries.items() if (ROOT / k).exists() and sha((ROOT / k).read_bytes()) != e["current_sha256"]]
        r["layer_c"]["changed_since_app_snapshot"] = moved
        print(f"C' app source vs app_source_snapshot_v1 : changed since snapshot={len(moved)} (informational)")
    A, B, C = r["layer_a"], r["layer_b"], r["layer_c"]
    print(f"A historical snapshot : {A['status']} {A['problems']}")
    print(f"B current data ({B['lock']}) : {B['status']} entries={B['entries']} superseded={B['superseded']} "
          f"changed={B['changed']} missing={B['missing']} manifest={B['manifest_problems']}")
    if B["historical_snapshots"]:
        hs = B["historical_snapshots"]
        print(f"B historical snapshots: {len(hs)} verified through data/source_lock.py; "
              f"status={sorted({v['status'] for v in hs.values()})}")
    print(f"B external artifacts  : {'PASS' if not (B['external_missing'] or B['external_mismatch']) else ('FAIL' if B['external_mismatch'] else 'NOT_VERIFIED')} "
          f"absent={B['external_missing']} hash_mismatch={B['external_mismatch']}")
    print(f"C application source  : drift={len(C['drift'])} (informational) {C['drift']}; "
          f"worktree-local entries not applicable on a clean checkout={len(C['worktree_local_not_applicable'])}")
    print(f"GUARD RESULT: {r['status']}")
    if json_out:
        Path(json_out).write_text(json.dumps(r, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return r["status"]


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
    try:
        eb.main()
    except FileNotFoundError as exc:
        if ".cache" not in Path(str(exc.filename or "")).parts:
            raise
        # Locked f5_source_lock.json (v1) pins 13 files under .cache/worktrees/f5-offline, and historical protected_inputs pin
        # 25 in total. They are not in Git; the lock cannot be satisfied on a clean checkout. Fail closed, name the blocker.
        print(
            "BLOCKED_BY_TV1_MERGE: the locked F5 source lock (v1) pins files of the legacy TV1 worktree "
            f"({exc.filename}); a repo-native source lock v2 (TV1+TV2 decision) is required. Nothing was skipped.",
            file=sys.stderr,
        )
        raise SystemExit(3)


def main(argv):
    ext = [argv[i + 1] for i, a in enumerate(argv) if a == "--external-root" and i + 1 < len(argv)]
    out = next((argv[i + 1] for i, a in enumerate(argv) if a == "--json" and i + 1 < len(argv)), None)
    if ext:
        EXTERNAL_ROOTS.extend(Path(p) for p in ext)
    if "--export-check" in argv:
        export_check()
        return 0
    return {"PASS": 0, "FAIL": 1, "NOT_VERIFIED": 2}[report(out)]


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
