# TV2 authoritative source inventory

`source_inventory.csv` is the consolidated inventory for Locations, Routes, Tariffs, Time parameters, and Emission factors. `build_inventory.py --check` verifies all eight primary source CSV hashes and record counts against the copied source snapshots, plus the inventory manifest hash. Package manifests and source registries/evidence registers are retained beside the selected CSVs.

## Branch comparison

- DATA-18C coordinates: final package is `origin/docs/tv2-data18-clean-coordinate-review` at `eeab7c3`; the 12-row CSV is byte-identical to `origin/docs/tv2-data18r-node-coordinates` at `d4f4592`. It is present in consolidated `origin/feature/tv2-data-integration`.
- ROAD-FINAL and ROAD-LEGAL: commits `6523906` and `c99c788`; their 16-row review and 8-row HICT legal supplement are both present with identical blobs in the consolidated branch.
- Tariff source packages: the three primary CSVs were introduced at `6a98e5e` and are preserved in the consolidated branch. The final consolidated branch HEAD is `3c6e0a8`.
- DATA-19: raw DATA-19A HEAD `9217299` and clean handoff `8d3b098` contain the same 35-row CSV. The clean handoff is the consolidated ancestor and the same blob is in the integration branch.
- DATA-20A: source head `05455ef` and clean handoff `98435a6` contain the same emission CSV; file history last records the sanitized package at `0271136`. The clean handoff is in the consolidated branch.

The remote refs were refreshed with `git fetch origin --prune` on 2026-12-11; no TV2 ref changed. Hash matches establish artifact identity, not operational approval.

## TV2 remote refs inspected

| Remote ref | Fetched tip |
|---|---|
| `origin/docs/tv2-data18-clean-coordinate-review` | `eeab7c339e0651dda556540d9859f74413965ed7` |
| `origin/docs/tv2-data18r-node-coordinates` | `d4f45922c1962b14be5aa3dc0a284d755bd42311` |
| `origin/docs/tv2-notebook-audit` | `bc6680d58da6b3cd263a90a10391b789071508b8` |
| `origin/feat/tv1-tv2-integration` | `af1c6f031c1d986a31662bcf95224420aa5945c1` |
| `origin/feat/tv2-logistics-data` | `089da23ec686b9ccefc2f6d5007cac3eb8b7c908` |
| `origin/feature/planning-tv2-data-integration` | `02001a2b8dc3b0d9389a7dfad144b2ec977c7a91` |
| `origin/feature/tv2-data-integration` | `3c6e0a8ab463000b390dbb0735ccc53293d86e2f` |
| `origin/feature/tv2-data13-18-final` | `8b319a4cd81a2640b16bb36477d5e385625f294a` |
| `origin/feature/tv2-data19-clean-handoff` | `8d3b09826e761bd28c2ea5da85ce2080831c7efb` |
| `origin/feature/tv2-data19a-time-parameters` | `92172995b42cdbbda552d51fcc876230de8edb61` |
| `origin/feature/tv2-data20a-clean-handoff` | `98435a6a4cd48a413383ea4d138655632009c584` |
| `origin/feature/tv2-data20a-emissions` | `05455efa7d1c19a5034c13503ec4ab098720048f` |
| `origin/feature/tv2-road-final` | `6523906f195460422f27852097978d3388cd6301` |
| `origin/feature/tv2-road-legal` | `c99c788a7d2d9e3eb4b5406c9bdc9570b987bca9` |
| `origin/fix/data-tv2-data18-guard-recovery` | `56f9ded2ae659a10cf8549fccf150d2090e2f869` |
| `origin/fix/data-tv2-nb02-validation` | `e8c6e3b29266f423ed76167c704633ecdedc7cce` |

The DATA-18R, raw DATA-19A, and raw DATA-20A refs are not ancestors of the consolidated branch, but their selected dataset files match the consolidated artifacts byte-for-byte. ROAD-FINAL, ROAD-LEGAL, and clean DATA-19/DATA-20A handoff commits are ancestors of the consolidated branch. The selected logistics tariff artifacts also match by blob.

## Package manifest revisions after PR #59 conflict resolution

The coordinate CSV and its source revision remain the selected `eeab7c3` snapshot.
The complete coordinate package manifest is retained byte-for-byte from `f5969c49041b4cdb0f7235f7a25b45eaddba63f2`,
which changed only the checksum of the protected-scope regression test; it did not change coordinates or approval flags.
The three tariff package manifests retain the Source Lock v2 revisions already on the feature branch at
`4bc98f1b0893005bb56a4642d5c27c9b0e08f8eb`. Their primary CSVs also remain byte-identical.
The inventory builder records these manifest revisions in `notes` and computes their actual current hashes.
Regenerated `source_inventory.csv` and the inventory's own manifest describe this combined checkout;
they do not replace historical source commits, modify package manifests, or confer operational approval.

## Import decisions

- Locations stay on the existing F1 path, with `estimated`, inactive, and pending status.
- Route records are imported only to `tv2_research_route`, separated from operational `tuyen`. The 16 ROAD-FINAL rows are 7 UNVERIFIED, 7 RESTRICTED, and 2 BLOCKED_ORIGIN_CONNECTOR. The 8 HICT legal rows are all NOT_DEMONSTRATED. None is logistics-ready.
- Barge tariffs are source-confirmed but applicability is pending and amounts are USD. Road freight prices are all MISSING. Published handling fees still have unresolved applicability and inclusion/VAT boundaries. They remain out of operational `bieu_phi`.
- DATA-19 has zero real-verified duration values, so it is not sent to the optimizer or time API.
- DATA-20A contains references and candidates, not approved project emission inputs; applicability, Vietnamese fleet/vehicle mapping, and required cargo-mass inputs remain unresolved.

The research-route API is read-only. It returns the original CSV row payload and source commit/hash. It cannot write routes, change approval flags, or feed F4/F5/Planning.

After a disposable PostGIS database is migrated, import the inventory and route research rows with:

```sh
DATABASE_URL='postgresql://USER:PASSWORD@127.0.0.1:PORT/bargelink_tv2_live_NAME?schema=public' npm --prefix apps/backend run tv2:import-research-routes
```

The importer checks the inventory manifest, all eight source CSV hashes and row counts, and the pending status of every route before it writes. It only writes `tv2_source_inventory` and `tv2_research_route`.
