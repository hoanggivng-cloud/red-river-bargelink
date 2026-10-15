FROM python:3.11-slim
WORKDIR /app
COPY pyproject.toml ./
COPY src ./src
ARG INSTALL_OCR=false
RUN if [ "$INSTALL_OCR" = "true" ]; then pip install --no-cache-dir ".[ocr]"; else pip install --no-cache-dir .; fi
USER 10001
EXPOSE 8000
CMD ["uvicorn", "bargelink_optimizer.app:app", "--host", "0.0.0.0", "--port", "8000"]
