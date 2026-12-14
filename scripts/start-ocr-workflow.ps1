# Starts the full Red River BargeLink End-to-End OCR stack locally on loopback:
#   1) Python FastAPI + PaddleOCR (ONNX Runtime) on http://127.0.0.1:8002
#   2) NestJS Backend (with loopback local EIR workflow + isolated synthetic JSON store) on http://127.0.0.1:3000
#   3) React + Vite Frontend on http://127.0.0.1:5173/#/eir

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$OcrDir = Join-Path $RepoRoot "services\ocr"
$BackendDir = Join-Path $RepoRoot "apps\backend"
$FrontendDir = Join-Path $RepoRoot "apps\frontend"
$StorePath = Join-Path $RepoRoot ".cache\eir-local-demo\eir-store.json"

Write-Host "==> [1/3] Starting Python OCR service on http://127.0.0.1:8002 ..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList @(
  "-NoExit",
  "-Command",
  "Set-Location '$OcrDir'; `$env:NO_PROXY='127.0.0.1,localhost'; .\.venv\Scripts\python.exe -m uvicorn bargelink_ocr.app:app --host 127.0.0.1 --port 8002"
)

Write-Host "==> [2/3] Starting NestJS Backend on http://127.0.0.1:3000 ..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList @(
  "-NoExit",
  "-Command",
  "Set-Location '$BackendDir'; `$env:NODE_ENV='development'; `$env:PORT='3000'; `$env:OCR_URL='http://127.0.0.1:8002'; `$env:FRONTEND_ORIGIN='http://127.0.0.1:5173'; `$env:EIR_LOCAL_DEMO_ENABLED='true'; `$env:EIR_BROWSER_READ_ENABLED='true'; `$env:EIR_REVIEW_MUTATIONS_ENABLED='true'; `$env:EIR_LOCAL_STORE_PATH='$StorePath'; `$env:NO_PROXY='127.0.0.1,localhost'; npm run start"
)

Write-Host "==> [3/3] Starting React Vite Frontend on http://127.0.0.1:5173 ..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList @(
  "-NoExit",
  "-Command",
  "Set-Location '$FrontendDir'; `$env:VITE_API_BASE_URL='http://127.0.0.1:3000/api/v1'; npx vite --host 127.0.0.1 --port 5173"
)

Write-Host ""
Write-Host "All 3 services launched! Open: http://127.0.0.1:5173/#/eir" -ForegroundColor Green
