# Local research optimizer demo

The Planning page can run the existing TV1 F4 and F5 v2 adapters against the
Python optimizer over HTTP. This path is disabled by default. It is intended
only for local `development` or `test` processes and uses the pinned synthetic
BASE CONTROL research artifacts. It does not create or persist a plan.

Set up and start the Python optimizer from `services/optimizer`:

```sh
uv venv .venv --python 3.11
uv pip install --python .venv/bin/python -e '.[dev]'
F5_RESEARCH_ROOT=../.. OPTIMIZER_ALLOW_SYNTHETIC=true \
  .venv/bin/uvicorn \
  bargelink_optimizer.app:app --host 127.0.0.1 --port 8001
```

Start NestJS from `apps/backend` with these local settings:

```sh
NODE_ENV=development PORT=3000 FRONTEND_ORIGIN=http://127.0.0.1:5173 \
  OPTIMIZER_URL=http://127.0.0.1:8001 \
  OPTIMIZER_ALLOW_INSECURE_LOOPBACK=true \
  OPTIMIZER_RESEARCH_DEMO_ENABLED=true npm run start:dev
```

Start the React app from `apps/frontend`:

```sh
VITE_API_BASE_URL=http://127.0.0.1:3000/api/v1 \
  VITE_OPTIMIZER_RESEARCH_DEMO_ENABLED=true \
  npm run dev -- --host 127.0.0.1
```

The browser section sends only the F5 objective and its explicit epsilon/delta
parameter. NestJS loads and verifies the fixed BASE CONTROL source artifacts,
constructs the optimizer contract, validates the response, and returns the
result. The F4 button sends an empty request and uses the pinned synthetic F4
example. Neither endpoint accepts arbitrary solver input. TV2 PENDING routes,
incomplete tariffs, and unverified parameters are not used.

Direct endpoints, when enabled, are `POST /api/v1/optimizer-research/f5/solve`
and `POST /api/v1/optimizer-research/f4/breakeven`. NestJS binds to
`127.0.0.1` whenever the demo is enabled. Production configuration rejects
`OPTIMIZER_RESEARCH_DEMO_ENABLED=true`.
