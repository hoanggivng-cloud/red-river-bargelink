# source-lock-v2-2026-12-10 (TV2-DATA-13L, closed by TV2-DATA-13E)

Source Lock v2 versions the lock on the input data of the TV2 research builders. It fixes the root cause of the tests that stopped at `verify_protected()`, while still detecting any unauthorised change to the data.

Status: `logistics_ready=false`. No data value was changed.

## Problem

Seven `protected_inputs.json` files (snapshots from 22–23/11/2026) pinned the whole repository at the moment they were taken:

| Entry class | Count | Why it does not work on a clean checkout |
|---|---|---|
| `.cache/worktrees/f5-offline/...` | 17 | TV1 code in another developer's worktree; never exists in a checkout |
| `apps/backend/.env` | 1 | Secret file |
| `apps/backend/tsconfig.build.tsbuildinfo` | 1 | Build artefact |
| Application source outside `data/` | 51–104 per snapshot | Changes legitimately with the other teams' work |
| `data/` files changed after the snapshot | 38 | See below |

The 38 changed `data/` files all have recorded causes:
- 32 are EOL normalisation by Git (`CHECKOUT_EOL_ONLY` / `UNIFORM_LF_CRLF_NORMALIZATION`);
- 5 are evidence HTML restored to their acquired bytes (the supersedes in `protected_data_v2`);
- 1 is the identity-routing snapshot, BOM + final CRLF (`JSON_BOM_INTERIOR_LF_FINAL_CRLF`).

## Design

| File | Role |
|---|---|
| `data/source_lock.py` | Stdlib-only verifier. The builders (`barge_price`, `capacity`, `cost_model`, `handling_price`, `road_price`, `schedule_time`, `road_routing/research_routes`) call `verify_historical_lock()` instead of their own loop |
| `source_lock_v2.json` | The current lock, produced by `build_source_lock_v2.py` (`--check` reproduces it byte-identically) |
| `supersedes.csv` | Changes declared by this lock version: old hash (equal to `protected_data_v2`), new hash, type, reason |
| `external_artifacts.json`, `SHA256SUMS.external` | External artefacts: relative path, SHA-256, size, source, version |
| `restore_snapshots.py` | Restores the original bytes of the 6 snapshots from `recovered_originals.zip` (only when the hash matches exactly) |
| `test_source_lock.py` | 18 tests |

### Entry classes and how each is checked

| Class | Meaning | Check |
|---|---|---|
| `REPO_MANAGED` (396) | `data/` file in Git | Missing → FAIL; hash differs from lock v2 → FAIL. A historical hash different from the current one must have a recorded transition, otherwise `UNDOCUMENTED_CHANGE` → FAIL |
| `EXTERNAL_REQUIRED` (1, `road.graphml`) | Outside Git | Looked up under the repo root and the external roots (`--external-root DIR`, repeatable, or `BARGELINK_EXTERNAL_DATA_ROOT`). Absent → `NOT_VERIFIED`, never PASS; wrong hash → FAIL |
| `APPLICATION_SOURCE` (104) | Outside `data/` | Not a data input; pipeline-guard layer C reports drift |
| `HISTORICAL_ONLY` (18) | Not part of any checkout | Never read |
| `SECRET_EXCLUDED` (1, `.env`) | Secret | Never read, hashed or distributed. Guard layer C also skips it |
| Unclassified | — | FAIL |

### Policy

- Historical snapshots are kept unchanged. Each snapshot's own hash is recorded in `historical_locks`; if it changes → FAIL.
- `source_lock_v2.json` may differ from `protected_data_v2.json` only at rows of `supersedes.csv`. Guard layer B checks this rule.
- Nothing is updated automatically: a changed file stays FAIL until a reviewed row is added to `supersedes.csv`.
- Local-only evidence is never a protected input. It stays under rule C13 (`pipeline-guard-v1-2026-12-06/evidence_check.py`).

## Changes declared in this version (20 rows of `supersedes.csv`)

| Type | Files | Meaning |
|---|---|---|
| `BUILDER_LOCK_DELEGATION` | 7 builders | Only the snapshot check now goes through `data/source_lock.py`; calculation logic and outputs are unchanged |
| `REGENERATED_MANIFEST` | `manifest.json` of handling-price, road-price, barge-price, cost-model, schedule-time | Produced by the builders themselves, writing only `manifest.json` |
| `BUILDER_CSV_EOL_LF` (13E) | `data/schedule_time.py` | 13L lock delegation plus an explicit LF line terminator in `csv_bytes()`; values, columns and row order unchanged |
| `REGENERATED_MANIFEST_EOL_LF` (13E) | `manifest.json` of schedule-time, capacity | `output_sha256` of 9 + 15 CSVs move from CRLF-byte to LF-byte hashes; `input_sha256` of the edited builders and of capacity `acquisition.json` (unchanged in Git since 6a98e5e; the old value was its CRLF checkout hash) |
| `AUDIT_HASH_STAMP_EOL_LF` (13E) | capacity `input_schema_audit.csv` | Only the 2 `sha256` cells of `scenario_times.csv` and `actual_schedule.csv` move from their CRLF to their LF hash; every other cell unchanged |
| `RESTORED_ORIGINAL_SNAPSHOT_BYTES` | 6 `protected_inputs.json` | Original bytes (CRLF; identity-routing with BOM) from `recovered_originals.zip`, status PASS_EXACT_HASH. JSON content is unchanged; `.gitattributes -text` keeps the bytes |

What changed in the regenerated manifests:
- only the `input_sha256` values;
- road-price also gets a new `handling_manifest_sha256`.

The changed values are the hash of the edited builder and the hashes of inputs that Git stores as LF (`acquisition.json`, robots.txt, `creation.json`…). `output_sha256` is unchanged.

13L regenerated these manifests with `output_sha256` unchanged; 13E regenerated schedule-time again and capacity for the first time (LF policy, below).

Two manifests still record the hash of the old `research_routes.py`, because rebuilding them needs `road.graphml` and the original Python:
- identity-routing;
- road-access.

They are build-time records, and no test checks that field.

## External artefacts (`SHA256SUMS.external`)

| Path under the external root | SHA-256 | Size | Required by builders |
|---|---|---|---|
| `data/road_routing/evidence/road.graphml` | `63115a4f3c41e1bd25916cc789182942b2f2443ecfeef0bf1d67372ae2787c16` | 629,429,762 B | Yes |
| `osm/corridor.osm.pbf` | `a404a72828e014de439e3d7b2e9155ab4b89d68246fa1e1bc00abc94bee1a565` | 42,296,602 B | No (reproduction source) |

Both hashes were computed during this session from the local copies (outside Git).

### Rebuild from the PBF (10/12/2026)

- **Method:** `calculate_routes.pbf_worker`, run in an isolated clone with the locked environment `.tools/road-routing` (OSMnx 2.1.1, osmium 4.3.2, networkx 3.7). It took 5 min 44 s.
- **Result:** 612,279 nodes and 1,424,005 edges, equal to the original, and the same size. But SHA-256 = `7e90033a…cdf0` ≠ `63115a4f…7c16`.
- **Line-by-line comparison:** 2,503 lines differ.
  - 2,502 lines differ only in the **order of items in merged attribute lists**, which is not deterministic in the simplification step.
  - The remaining line is the graph creation timestamp.

Conclusion: **the graph content is reproducible, but the bytes are not**. The only valid artefact is still the original bytes with the hash above. The rebuilt graph is not accepted as a substitute. The rebuilt file was produced in scratch only, was not copied into the repository and was not committed.

**Proposal:** store `road.graphml` and the PBF in an external store (release asset or a private bucket) together with `SHA256SUMS.external`, and verify them with `--external-root`.

## Limitations and remaining issues

**1. RESOLVED in TV2-DATA-13E (LF policy approved by the owner).** `schedule_time.csv_bytes` (also used by capacity) now writes LF explicitly, so the 9 schedule-time and 15 capacity CSVs built on Windows or Linux equal the LF blobs Git stores; Git bytes of those CSVs did not change. `eol_normalization.csv` is the proof table, checked by `test_11` from current bytes alone:
- 23 CSVs are `EOL_ONLY`: converting the LF file back to CRLF gives exactly the hash the previous manifest recorded;
- capacity `input_schema_audit.csv` is `HASH_STAMPS_ONLY`: after restoring the 2 CRLF stamps and CRLF line endings, it gives the previous manifest hash.

Not changed: historical `protected_inputs.json` (capacity's still pins the CRLF hashes of the schedule-time CSVs and passes through recorded transitions), TV1 evidence and TV1 locks. The TV1 locks (`data-contract`, `research-dataset` and its BASE run, `tv1-scenario-inputs`, `tv1-scenario-signoff`) pin the CRLF hashes of `scenario_times.csv` and `capacity_scenarios.csv`. TV1 reads those two files from `recovered_originals.zip`, and the bytes in Git were already LF before 13E, so nothing changes for TV1. If TV1 later wants to read the LF files from Git, that is TV1's decision.

**2. RESOLVED in TV2-DATA-18A: `road_access.py --check` uses Source Lock v2.**

`artifacts()` no longer compares the 520 hashes of `road-access/protected_inputs.json` directly. Before this change, 84 of them differed, and all 84 are explained by the lock:

| Mismatches | Explanation |
|---|---|
| 39 | APPLICATION_SOURCE: app/docs drift, reported |
| 18 | HISTORICAL_ONLY: `.cache/worktrees` and build-artefact paths, never looked up |
| 1 | SECRET_EXCLUDED `.env`, never read |
| 1 | EXTERNAL_REQUIRED `road.graphml`, outside Git |
| 25 | REPO_MANAGED with a recorded transition: 20 supersedes and 5 restored evidence HTML |

None of them was a real data change.

How it works now:
- `verify_inputs()` calls `verify_historical_lock` and reads the graph only from a copy whose hash equals `external_required` (`--external-root` or `BARGELINK_EXTERNAL_DATA_ROOT`).
- Graph absent: exit 2, NOT_VERIFIED. Wrong hash: FAIL.

**Manifest.** The road-access `manifest.json` is **not regenerated**. `tv2-pre-contract-audit` anchors its bytes (`31a7a677…`), and TV1's `data_contract.py` checks that anchor.

`--check` still compares the 44 data outputs byte for byte, and every manifest field (outputs, graph, flags) exactly. The only exception is `input_sha256`, where each difference must be explained, otherwise FAIL:

| Kind | Files |
|---|---|
| `CHECKOUT_EOL_ONLY` | `protected_inputs.json`, `historical_hash_drift.json` |
| `SOURCE_LOCK_TRANSITION` | `research_routes.py` (supersede) |
| `BUILD_CODE_DRIFT` | `road_access.py`, `test_road_access.py` (code outside the data lock, reported) |

Regenerating this manifest requires TV1 to update the anchor first.

**3. The TV1 suites still FAIL (with the facade loaded from the f5-offline worktree):** data-contract, research-dataset, BASE export, tv1-scenario-inputs and signoff. The cause is TV1's F5 source lock v1 (`f5_source_lock.json`, pinned by layer A), which pins `.cache/worktrees/f5-offline/...`. The result is identical before and after this change. Owner: TV1.
