# EIR local demo: integrity and review boundary

This contribution extends PR #72 without changing OCR algorithms, Prisma models,
production provenance, or operational permissions. It preserves the original
`EirReviewAudit` contract: only successful confirm/reject decisions create review
events. Upload/OCR/validate are not a full lifecycle audit.

## Isolated startup

Local demo requires development/test, loopback binding, and an explicit absolute
`EIR_LOCAL_STORE_PATH` pointing to a `.json` file in a dedicated directory named
`eir-local-demo`. For example, resolve `<repo>/.cache/eir-local-demo/store.json`
to an absolute path. The updated Windows starter resolves that path itself.
Missing storage is a startup error, never a PostgreSQL fallback. Use a disposable
PostGIS database for the rest of the application when testing this workflow.
Do not point testing at the accepted demo database.

Store paths reject symlinks (including broken links), shared/hard-linked files,
and parent directories writable by other users on POSIX. macOS system aliases
`/tmp` and `/var` are allowed only when they resolve to `/private/tmp` and
`/private/var`. Configuration is operator-trusted; another program with the same
OS user's filesystem permissions is outside this local demo's security boundary.

## Exclusive ownership and recovery

The repository acquires `<store>.lock` using exclusive directory creation at
module startup. Only one repository/process owns a store, including preview
writes. A second process fails startup rather than loading a stale snapshot.
The owner holds the lock for its complete lifetime; synchronous read/modify/write
operations cannot interleave in that process. Different documents therefore
cannot overwrite one another's successful writes.

Graceful application shutdown releases only its matching owner token. SIGKILL,
power loss, or incomplete lock acquisition leaves the store locked. There is no
PID guessing, timeout-based lock stealing, or automatic stale-lock deletion.
For recovery: stop all processes that could use this store, inspect/back up the
store and lock metadata, validate the JSON, and have the operator remove the lock
only after verifying exclusive access. Never automate this while another owner
may still exist. Preserve orphan temporary files for inspection after a crash.

The JSON write uses a unique exclusive temporary file, flushes that file, closes
it and renames it beside the destination. A reported pre-rename failure leaves
the previous document and audit together unchanged; its own temporary file is
removed. Abrupt termination can leave an orphan `.tmp`. Directory metadata is
not fsynced; no power-loss durability guarantee or distributed/network filesystem
support is claimed. Preview bytes are separate from the JSON transaction.

Invalid schema, arrays, metadata, OCR envelopes, document/attempt/audit links,
terminal-state consistency, or actor/provenance metadata fail closed. Corruption
is never replaced by empty arrays and never silently overwritten. Legacy local
stores with unsupported real/estimated labels must be retained for manual
inspection, not automatically converted to synthetic.

## Review request contract

Both local-demo confirm and reject require the exact displayed snapshot:

```json
{
  "sourceAttemptNumber": 1,
  "expectedRevision": 0,
  "expectedSnapshotHash": "<64 lowercase hex characters>"
}
```

Confirm also requires `pages`; reject requires a reason. Missing or malformed
snapshot fields return 400. Stale attempt/hash/revision and terminal documents
return 409; unknown documents return 404. The wrapper does not fill missing
snapshot values from the current server state. Frontend keeps the snapshot with
the displayed document and submits it for both review actions.

## Provenance, browser and actor

Local-demo uploads/fixtures accept only synthetic data; real/estimated/forged
labels are rejected server-side. F10 receives SYNTHETIC, never VERIFIED from this
path. Actor identity remains null/unverified/local_demo, including when a client
sends forged actor fields. No F14 identity or operator name is fabricated.

Every mutation requires an exact loopback Origin in the same normalized
FRONTEND_ORIGINS allowlist used by CORS. The shared parser retains the legacy
FRONTEND_ORIGIN fallback and defaults to localhost:5173 and 127.0.0.1:5173.
Missing, null, foreign and non-loopback Origins are denied before work begins.
General CORS approval for LAN/staging does not grant local-demo mutation rights.
Cross-site Fetch Metadata alone is not rejected when Origin is explicitly approved:
a localhost frontend calling a 127.0.0.1 API may legitimately send that metadata. CORS is not the authorization boundary. This restriction is
an additional local browser safeguard, not authentication: a local non-browser
client can set Origin. The environment remains isolated and developer-operated;
shared/public/proxied deployment and operational use require an approved F14
identity, permissions, session/CSRF and provenance contract.

The UI checks the explicit eirLocalDemo capability and fails closed during
loading, errors or absence. The capability allows an isolated demo; it does not
assert OCR engine readiness. Engine readiness is known only from extraction
results/errors. Existing token-protected workflow APIs remain unchanged and no
token is shipped to the browser. Read-only research history remains available
through its existing guard.

F3 displays decision, local time (Asia/Ho_Chi_Minh), resulting status, revision,
source OCR attempt, actor verification/source and rejection reason. A first
terminal decision can reliably show pending → terminal under the current
contract. Missing metadata is labeled unavailable. F10 remains statistics, not a
full audit timeline. Displaying an actual reviewer identity requires F14 approval.

## Regression commands

```sh
cd apps/backend
npm run lint
npm run typecheck
npm run build
npm test
npm run test:e2e
# Disposable loopback PostGIS DB only, database name ending in _test:
# Set DATABASE_URL and EIR_PERSISTENCE_TEST_DATABASE_URL to that disposable DB.
npx prisma migrate deploy
EIR_PERSISTENCE_TEST_REQUIRED=1 npm test -- --runTestsByPath src/eir-persistence/eir-persistence.integration.spec.ts

cd ../frontend
npm run lint
npm run typecheck
npm run build
node --test tests/*.test.mjs
```

The file-store suite forks real processes to verify exclusive ownership, refusal
after an owner crash and normal release. HTTP regression covers concurrent
same/different-document reviews, snapshot errors, duplicate decisions, actor
spoofing and provenance/Origin refusal. All file fixtures are disposable.
The optional real-OCR frontend workflow test requires a separately configured
local-demo file store and matching Origin; it is not run against the accepted DB.
