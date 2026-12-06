# syntax=docker/dockerfile:1.7
# Two explicit modes (TV1-06J). They share only the `runtime` stage; research data is
# never reachable from the default target, whatever the BuildKit cache holds.
#
# DEFAULT (last stage, so a plain `docker build .` and docker-compose build it):
#   no research data in the image, F5_RESEARCH_ROOT points at a directory that does not
#   exist, so the service starts but answers every solve with 503 OPTIMIZER_UNAVAILABLE.
#     docker build -t bargelink-optimizer:default .
#
# EXPLICIT RESEARCH (BuildKit; only when asked for with --target with-research):
#   stage the 8 hash-pinned BASE files, then pass BOTH the tree as the named context
#   `research` and its content identity as RESEARCH_TREE_ID:
#     python scripts/stage_research_context.py --repo-root ../.. --out ../../.cache/research-stage
#     docker build --target with-research \
#       --build-context research=../../.cache/research-stage \
#       --build-arg RESEARCH_TREE_ID=$(python scripts/stage_research_context.py --tree-id ../../.cache/research-stage) \
#       -t bargelink-optimizer:research .
#   The build fails unless /srv/research holds exactly the 8 pinned files, with that tree id
#   and passing research_base.load_base (manifest hash + every artifact hash).
#
# Why the tree id: BuildKit's cache key for `COPY --from=<named context>` does not include
# the context's content, so a layer cached from one source was served for another. The
# build-arg is consumed by a RUN placed before the COPY, so a different tree is a different
# cache chain, and the verify step after the COPY rejects anything else. No stage is named
# like the context (a stage called `research` was silently replaced by it before).
FROM python:3.11-slim AS runtime
WORKDIR /app
COPY pyproject.toml ./
COPY src ./src
ARG INSTALL_OCR=false
RUN if [ "$INSTALL_OCR" = "true" ]; then pip install --no-cache-dir ".[ocr]"; else pip install --no-cache-dir .; fi
ENV F5_RESEARCH_ROOT=/srv/research
EXPOSE 8000
CMD ["uvicorn", "bargelink_optimizer.app:app", "--host", "0.0.0.0", "--port", "8000"]

FROM runtime AS with-research
ARG RESEARCH_TREE_ID
RUN test -n "$RESEARCH_TREE_ID" || { echo "RESEARCH_TREE_ID is required for --target with-research" >&2; exit 1; }
COPY scripts/stage_research_context.py /opt/verify/stage_research_context.py
COPY --from=research / /srv/research/
RUN python /opt/verify/stage_research_context.py --verify /srv/research --expect-tree-id "$RESEARCH_TREE_ID" \
    && rm -rf /opt/verify
USER 10001

# Keep last: this is what an untargeted build produces.
FROM runtime AS default
USER 10001
