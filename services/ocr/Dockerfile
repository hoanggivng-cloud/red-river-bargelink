ARG PYTHON_VERSION=3.11
FROM python:${PYTHON_VERSION}-slim
WORKDIR /app
COPY pyproject.toml ./
COPY src ./src
# Node ids, enums, bounds, ROI and the planned-container list are plain files.
COPY config ./config
COPY fixtures ./fixtures
ENV BARGELINK_OCR_CONFIG_DIR=/app/config
ENV BARGELINK_OCR_PLANNED_FILE=/app/fixtures/planned_containers.json
ARG INSTALL_OCR=false
# Home for the non-root user; PaddleOCR caches models under it.
RUN mkdir -p /home/ocr && chown 10001:10001 /home/ocr
ENV HOME=/home/ocr
ENV PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK=True
# Default build: base service only (pdfplumber path). The [ocr] extra is opt-in
# and is built and smoke-tested by .github/workflows/ocr-docker.yml.
RUN if [ "$INSTALL_OCR" = "true" ]; then \
      apt-get update \
      && apt-get install -y --no-install-recommends libgomp1 libglib2.0-0 libgl1 \
      && rm -rf /var/lib/apt/lists/* \
      && pip install --no-cache-dir ".[ocr]"; \
    else \
      pip install --no-cache-dir .; \
    fi
# The runtime network is internal (no internet), so fetch the published models now.
RUN if [ "$INSTALL_OCR" = "true" ]; then \
      python -c "from bargelink_ocr.paddle_engine import PaddleEngine; PaddleEngine().warmup()" \
      && chown -R 10001:10001 /home/ocr; \
    fi
USER 10001
EXPOSE 8000
CMD ["uvicorn", "bargelink_ocr.app:app", "--host", "0.0.0.0", "--port", "8000"]
