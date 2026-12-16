# PR #72: integration with main — 2026-12-14

PR parent: `05c5302f32811585b049ec1939314222998dd508`.
Main parent: `805a783ea53b655a9122d816e8e641039765607f`.
Integration used a normal merge in an independent temporary clone. The accepted
Vite/NestJS checkout, F14 branch, uncommitted memory, untracked files and demo
PostgreSQL databases were not modified.

## Resolution and security policy

The only textual conflict was the import block in `config/environment.ts`.
Both `parseFrontendOrigins` and `validateLocalStorePath` are retained. Main's
parser, precedence (`FRONTEND_ORIGINS` over legacy `FRONTEND_ORIGIN`), exact-origin
validation, defaults and general CORS middleware remain intact. Local-demo still
requires explicit safe storage; missing path fails startup without PostgreSQL
fallback. Production remains closed.

A compatibility issue required an additional integration change: the local-demo
guard previously read only the singular variable. It now uses the same normalized
`FRONTEND_ORIGINS` array as CORS. A shared predicate additionally restricts EIR
mutation origins to explicitly approved localhost/127.0.0.1/[::1] origins. General
LAN or staging CORS permission does not grant local-demo mutation rights. Missing
or literal-null Origin is denied for mutations; guarded reads keep their policy.

An approved localhost browser calling a 127.0.0.1 API can legitimately send
`Sec-Fetch-Site: cross-site`. The exact validated Origin allowlist is therefore
the decision criterion rather than a blanket Fetch Metadata rejection. Foreign
Origins remain denied before OCR or storage work. This does not implement F14:
Origin is a browser safeguard, not authentication, and the local-only environment
restriction, synthetic provenance and unverified actor remain mandatory.

## Tests actually run

| Check | Result |
| --- | --- |
| Backend lint/typecheck/build | PASS |
| Backend full Jest | 561 PASS, 67 environment-gated SKIP, 0 FAIL |
| Focused configuration/CORS/EIR/store/lifecycle suites | 70 PASS, 0 FAIL |
| PostgreSQL EIR persistence | 16 PASS, 0 FAIL |
| Backend HTTP e2e | 1 PASS, 19 environment-gated SKIP, 0 FAIL |
| Frontend lint/typecheck/build | PASS |
| Frontend full suite including F3/F10 regressions | 170 PASS, 13 environment-gated SKIP, 0 FAIL |
| docker compose config --quiet | PASS |
| Diff whitespace and unresolved-conflict review | PASS |

PostGIS 16 tests used a new temporary-storage container, loopback port 55439,
database `bargelink_pr72_merge_test`. All nine migrations and all write tests
were confined to that disposable database. No seeds, imports or accepted demo
rows were changed. PostgreSQL confirm/reject/rollback and concurrent terminal
review remained intact. Real-process file ownership, crash lock, corruption,
snapshot 400/404/409 contracts and actor/provenance regression suites passed.

New HTTP coverage checks both local browser aliases plus IPv6, approved Origin
with cross-site Fetch Metadata, rejected foreign/missing/null Origin, rejection
of legacy Origin when a list overrides it, and denial of LAN/staging mutations
even when general CORS permits them. Configuration tests cover disabled/missing
path, enabled/missing path, valid isolated path and production restrictions.

Main's incoming research/TLC, route-map, report, schema and fixture changes are
preserved. No OCR algorithm was changed in conflict resolution. The existing
large Hybrid evidence build warning remains. Live OCR extraction was not retested
or repaired here; the previously observed HTTP 502 is still an open runtime
verification issue, and HTTP health alone does not resolve it.

All original four PR commits and three audit-fix commits remain ancestors of the
merge. Remote CI and reviewer approval must be checked on the new merge SHA;
local test results are not a claim that GitHub CI has passed.
