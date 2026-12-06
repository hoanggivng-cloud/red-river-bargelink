# syntax=docker/dockerfile:1.7
# Default build (context = services/optimizer, what docker-compose does) is unchanged
# and stays FAIL-CLOSED: without the pinned BASE research package the service starts
# but answers every solve with 503 OPTIMIZER_UNAVAILABLE.
#
# To bake the approved BASE CONTROL package in (BuildKit only), stage it first and
# pass it as the named context `research`:
#   python scripts/stage_research_context.py --repo-root ../.. --out ../../.cache/research-stage
#   docker build --build-context research=../../.cache/research-stage -t bargelink-optimizer .
# The staged tree holds only the 8 hash-pinned BASE files; nothing else from data/ and
# no secrets enter the image. Alternative without rebuild: mount the same tree
# read-only and set F5_RESEARCH_ROOT (see README).
FROM scratch AS research

FROM python:3.11-slim
WORKDIR /app
COPY pyproject.toml ./
COPY src ./src
ARG INSTALL_OCR=false
RUN if [ "$INSTALL_OCR" = "true" ]; then pip install --no-cache-dir ".[ocr]"; else pip install --no-cache-dir .; fi
# Empty unless the named context `research` is supplied (then: the staged BASE tree).
COPY --from=research / /srv/research/
ENV F5_RESEARCH_ROOT=/srv/research
USER 10001
EXPOSE 8000
CMD ["uvicorn", "bargelink_optimizer.app:app", "--host", "0.0.0.0", "--port", "8000"]
