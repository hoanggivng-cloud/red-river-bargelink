from fastapi import FastAPI

from bargelink_optimizer.breakeven_api import router as breakeven_router
from bargelink_optimizer.f5_http_api import router as f5_router

app = FastAPI(title="BargeLink optimizer (internal)")
app.include_router(breakeven_router)
app.include_router(f5_router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
