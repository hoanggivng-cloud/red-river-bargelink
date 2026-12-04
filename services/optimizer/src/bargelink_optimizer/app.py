from fastapi import FastAPI

from bargelink_optimizer.breakeven_api import router as breakeven_router

app = FastAPI(title="BargeLink optimizer (internal)")
app.include_router(breakeven_router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
