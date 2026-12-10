# Local stack startup checks

- Python `GET http://127.0.0.1:8001/health` returned `{"status":"ok"}`.
- NestJS `GET http://127.0.0.1:3000/api/v1/health` reported optimizer `up`;
  database and OCR were `down` because neither service is part of this optimizer
  E2E. Existing Planning read panels therefore show their normal DB/API errors.
- Vite returned HTTP 200 on `127.0.0.1:5173`.
- `lsof` showed Python, NestJS, both Vite instances, and Chrome DevTools bound
  only to IPv4 `127.0.0.1`.
- The browser's actual CORS responses and OPTIONS preflight allowed only
  `http://127.0.0.1:5173`; captured headers are in `cors-preflight.txt` and
  `browser-e2e-results.json`.
- All local services and the isolated headless browser were stopped after the
  checks; no service listener remains.
