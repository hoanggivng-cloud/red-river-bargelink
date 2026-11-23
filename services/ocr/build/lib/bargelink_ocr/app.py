from fastapi import FastAPI

app = FastAPI(title="BargeLink ocr (internal)")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
