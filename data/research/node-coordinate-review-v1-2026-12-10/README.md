# TV2 coordinate candidate source used by the live-data MVP

This import uses `coordinate_decisions.csv` from `origin/docs/tv2-data18r-node-coordinates` at `d4f45922c1962b14be5aa3dc0a284d755bd42311` (the same artifact is retained in `origin/feature/tv2-data-integration`). The artifact SHA-256 is `35a0321d17cef2c372959737909d05e77c4fd283365cb042ae8f314336c8c1aa`, matching the pinned input hash in `manifest.json`.

The 12 rows are DATA-18C owner-selected research coordinates. Every row remains `verification_status=PENDING`, `field_verified=false`, and `logistics_ready=false`. `RESEARCH_APPROVED` is a research-use decision, not operational approval. No route, price, or schedule is imported from these coordinate records.

Eleven coordinates have `source_status=USER_SELECTED_NO_PRIMARY_SOURCE`. `PORT001_BERTH` is derived as the midpoint of HICT berth coordinates transcribed from notice 700/TB-HICT; it is still not a field-verified or HICT-confirmed barge mooring point. The importer preserves each record's role, source reference, derivation and verification methods, research status, conditions, and limitations in `diem_nut.tv2_provenance`.

The application labels all imported points `estimated` and inactive. The code-to-UUID mapping is deterministic for inserts; reruns upsert on the source code, preserve an existing UUID, and skip unchanged records. The importer refuses any database except a database whose name begins `bargelink_tv2_live_` on host `127.0.0.1`.

From the repository root, after provisioning an isolated PostGIS database and applying migrations, run:

```sh
DATABASE_URL='postgresql://USER:PASSWORD@127.0.0.1:PORT/bargelink_tv2_live_NAME?schema=public' npm --prefix apps/backend run tv2:import-coordinates
```

The importer checks the pinned SHA-256 before parsing; it aborts rather than using a changed or truncated source artifact.
