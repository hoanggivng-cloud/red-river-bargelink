"""Derive protected_data_v2.json from the historical protected_inputs.json (never edits it).

Exactly the entries listed in SUPERSEDE change; each new hash must equal BOTH the hash in
recovered_originals.zip's historical inventory AND the hash in the road-price manifest.
"""
import hashlib, json, sys, zipfile
from pathlib import Path

ROOT = next(p for p in Path(__file__).resolve().parents if (p / "data/research_dataset.py").exists())
OLD = ROOT / "data/research/road-access-v1-2026-11-23/protected_inputs.json"
REC = ROOT / "data/research/provenance-recovery-v1-2026-11-24"
RP = ROOT / "data/research/road-price-v1-2026-11-23/manifest.json"
SUPERSEDE = [
    "data/research/road-price-v1-2026-11-23/evidence/ttl-regional.html",
    "data/research/road-price-v1-2026-11-23/evidence/ttl-bacninh.html",
    "data/research/road-price-v1-2026-11-23/evidence/antvina.html",
    "data/research/road-price-v1-2026-11-23/evidence/hlshipping.html",
    "data/research/handling-price-v1-2026-11-22/evidence/hict-price-index.html",
]
HP_ACQ = ROOT / "data/research/handling-price-v1-2026-11-22/acquisition.json"
sha = lambda b: hashlib.sha256(b).hexdigest()


def build():
    old = json.loads(OLD.read_bytes())
    zf = zipfile.ZipFile(REC / "recovered_originals.zip")
    inv = json.loads((REC / "recovery_inventory.json").read_bytes()) + json.loads(
        (REC / "additional_recovery_inventory.json").read_bytes()
    )
    hist = {r["file"]: r["historical_sha256"] for r in inv}
    rp = json.loads(RP.read_bytes())["input_sha256"]
    for row in json.loads(HP_ACQ.read_bytes()):  # handling-price pack records its own acquired hashes
        if "sha256" in row and row["evidence_file"] in SUPERSEDE:
            rp[row["evidence_file"]] = row["sha256"]
    entries = {k: v for k, v in old.items() if k.startswith("data/")}
    supersedes = {}
    for path in SUPERSEDE:
        new = sha(zf.read(path))
        if not (new == hist[path] == rp[path]):
            raise SystemExit("Original bytes not triple-verified: " + path)
        supersedes[path] = {
            "old_sha256_lf_normalized": entries[path],
            "new_sha256_acquired_bytes": new,
            "verified_against": ["recovered_originals.zip", "recovery_inventory", "road-price manifest input_sha256 or handling-price acquisition.json"],
        }
        entries[path] = new
    out = {
        "version": "protected_data_v2",
        "derived_from": "data/research/road-access-v1-2026-11-23/protected_inputs.json",
        "derived_from_sha256": sha(OLD.read_bytes()),
        "scope": "data/ only (immutable research data snapshot)",
        "entry_count": len(entries),
        "supersedes": supersedes,
        "entries": entries,
    }
    return (json.dumps(out, indent=2, ensure_ascii=False, sort_keys=True) + "\n").encode("utf-8")


if __name__ == "__main__":
    body = build()
    target = Path(__file__).with_name("protected_data_v2.json")
    if "--check" in sys.argv:
        raise SystemExit(0 if target.read_bytes() == body else "protected_data_v2.json differs")
    target.write_bytes(body)
    print("wrote", target.name, len(json.loads(body)["entries"]), "entries")
