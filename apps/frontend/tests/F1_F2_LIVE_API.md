# F1/F2 live API client test

This opt-in test calls the Frontend F1/F2 API client functions against a real NestJS process and a disposable PostgreSQL/PostGIS database. It is a local manual verification; the current GitHub Actions workflow does **not** invoke this test.

## Requirements

- Node.js 24 and npm dependencies installed in `apps/backend` and `apps/frontend`.
- Docker with the `postgis/postgis:16-3.5` image available.
- A free loopback port for PostgreSQL (`55439`) and the NestJS test process (`3101`).

## Run

From the repository root, start a new disposable database container. Use the exact test database name ending in `_test`:

```sh
docker run --rm -d \
  --name bargelink-f1f2-live-test \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=bargelink_f1f2_test \
  -p 127.0.0.1:55439:5432 \
  postgis/postgis:16-3.5
```

Wait until PostgreSQL accepts connections, then apply only the repository migrations to that new database and build the Backend entry point:

```sh
cd apps/backend
export BARGELINK_TEST_DATABASE_URL='postgresql://postgres:postgres@127.0.0.1:55439/bargelink_f1f2_test?schema=public'
DATABASE_URL="$BARGELINK_TEST_DATABASE_URL" npx prisma migrate deploy
npx prisma generate
npm run build
```

Run the opt-in Frontend client test. The test verifies the database name, loopback host and PostGIS extension, starts its own NestJS process with that exact database URL, and refuses a busy API port instead of connecting to an existing service:

```sh
cd ../frontend
RUN_LIVE_F1_F2_API_TESTS=1 \
BARGELINK_TEST_DATABASE_URL="$BARGELINK_TEST_DATABASE_URL" \
BARGELINK_TEST_API_PORT=3101 \
node --test tests/f1-f2-live-api.test.mjs
```

On completion or failure, the test attempts API deletion for created IDs, then removes any remaining rows only when both `sourceName` and the run-specific random prefix match. Cleanup errors fail the test. If the process is interrupted before cleanup finishes, discard the disposable database container; do not point the test at a shared or development database.

Stop the container after the run:

```sh
docker stop bargelink-f1f2-live-test
```

## Known limitations

- The test is not wired into an npm script or CI workflow. Run it explicitly with the command above.
- Frontend `test:p0` references the missing `apps/frontend/public/templates/excel-import-v1.xlsx` asset (TV6) and `apps/frontend/public/eir-fixtures/icd_valid_barge.pdf` fixture (TV3). These are outside this API integration test and were not changed here.
