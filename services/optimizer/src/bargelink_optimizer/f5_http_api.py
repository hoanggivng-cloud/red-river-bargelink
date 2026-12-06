"""F5 HTTP route: POST /internal/v1/f5/solve (contract planning-optimizer-http.v1).

Responsibilities of this module only: transport checks (Content-Type, Accept,
body size), admission control, running the blocking solve off the event loop,
and turning an AdapterResponse into an HTTP response. All contract logic lives
in f5_http_adapter.handle_solve; the MILP lives in milp.solve_plan.

Resource safety (what is and is not guaranteed):
* body size is capped while streaming, before JSON parsing;
* at most ``max_concurrent`` solves run; extra requests are rejected at once with
  429 OPTIMIZER_BUSY (retryable=true: the request was not accepted);
* the solve runs in a worker thread, so the event loop stays responsive;
* ``time_budget_s`` limits SCIP only. There is NO hard wall-clock timeout for the
  whole request: a Python thread cannot be killed. A hard deadline would need
  process isolation (separate issue, not done here).

Access control (mTLS / auth) is not implemented here: run on a trusted internal
interface only, never expose publicly.
"""

from __future__ import annotations

import logging
import os
from collections.abc import Callable
from dataclasses import dataclass, field

# Stdlib JSON string scanner (C-accelerated); runtime-public, absent from typeshed.
from json.decoder import scanstring as json_scanstring  # type: ignore[attr-defined]
from typing import Annotated, Any

import anyio.to_thread
from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from starlette.requests import ClientDisconnect

from bargelink_optimizer.f5_http_adapter import (
    AdapterError,
    AdapterLimits,
    AdapterPolicy,
    AdapterResponse,
    detail,
    error_response,
    handle_solve,
    internal,
    parse_json_body,
)

ROUTE = "/internal/v1/f5/solve"
ENV_MAX_BODY = "OPTIMIZER_F5_MAX_BODY_BYTES"
ENV_MAX_CONCURRENT = "OPTIMIZER_F5_MAX_CONCURRENT_SOLVES"
ENV_MAX_SHIPMENTS = "OPTIMIZER_F5_MAX_SHIPMENTS"
ENV_MAX_TRIPS = "OPTIMIZER_F5_MAX_TRIPS"
DEFAULT_MAX_BODY_BYTES = 4 * 1024 * 1024  # PENDING_DECISION (PD-4, with limits)
DEFAULT_MAX_CONCURRENT = 2
# Concurrent off-loop body parses used only to echo correlation fields on a 429.
DEFAULT_MAX_BUSY_PARSES = 4
MAX_ECHO_LEN = 256
# Hard cap on bytes inspected by the O(1) correlation prefix scan (429 path).
PREFIX_SCAN_BYTES = 4096
ECHO_KEYS = (
    "request_id",
    "plan_id",
    "idempotency_key",
    "input_sha256",
    "input_schema_version",
)
RETRY_AFTER_S = "5"

log = logging.getLogger(__name__)
router = APIRouter()


class SolveGate:
    """Non-blocking admission counter. Single event loop, so no lock is needed."""

    def __init__(self, max_concurrent: int) -> None:
        self.max_concurrent = max_concurrent
        self.active = 0

    def try_enter(self) -> bool:
        if self.active >= self.max_concurrent:
            return False
        self.active += 1
        return True

    def leave(self) -> None:
        self.active -= 1


@dataclass
class F5Runtime:
    policy: AdapterPolicy = field(default_factory=AdapterPolicy)
    max_body_bytes: int = DEFAULT_MAX_BODY_BYTES
    gate: SolveGate = field(default_factory=lambda: SolveGate(DEFAULT_MAX_CONCURRENT))
    # Bounds the CPU spent parsing rejected bodies (429 correlation echo).
    busy_parse_gate: SolveGate = field(
        default_factory=lambda: SolveGate(DEFAULT_MAX_BUSY_PARSES)
    )
    # Fault-injection hook for tests; None means the real MILP solver.
    solver: Callable[..., dict[str, Any]] | None = None


def _env_int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if raw is None:
        return default
    if not raw.isdigit() or int(raw) < 1:
        raise ValueError(f"{name} must be a positive integer")
    return int(raw)


def runtime_from_env() -> F5Runtime:
    limits = AdapterLimits(
        max_shipments=_env_int(ENV_MAX_SHIPMENTS, AdapterLimits.max_shipments),
        max_trips=_env_int(ENV_MAX_TRIPS, AdapterLimits.max_trips),
    )
    return F5Runtime(
        policy=AdapterPolicy(limits=limits),
        max_body_bytes=_env_int(ENV_MAX_BODY, DEFAULT_MAX_BODY_BYTES),
        gate=SolveGate(_env_int(ENV_MAX_CONCURRENT, DEFAULT_MAX_CONCURRENT)),
    )


def get_runtime(request: Request) -> F5Runtime:
    """Build once per app from env; tests override via dependency_overrides."""
    runtime = getattr(request.app.state, "f5_runtime", None)
    if runtime is None:
        runtime = runtime_from_env()
        request.app.state.f5_runtime = runtime
    assert isinstance(runtime, F5Runtime)
    return runtime


def _respond(result: AdapterResponse) -> JSONResponse:
    headers = {"Cache-Control": "no-store"}
    if result.status_code in (429, 503):
        headers["Retry-After"] = RETRY_AFTER_S
    return JSONResponse(result.body, status_code=result.status_code, headers=headers)


def _reject(error: AdapterError) -> JSONResponse:
    return _respond(error_response(error))


def _media_ok(header: str | None, *, accept: bool) -> bool:
    if header is None:
        return False
    parts = [p.split(";")[0].strip().lower() for p in header.split(",")]
    if accept:
        return any(p in ("application/json", "application/*", "*/*") for p in parts)
    if len(parts) != 1 or parts[0] != "application/json":
        return False
    params = [p.strip().lower() for p in header.split(";")[1:]]
    return all(p in ("charset=utf-8", 'charset="utf-8"') for p in params)


async def _read_body(request: Request, limit: int) -> bytes | None:
    """Return the body, or None when it exceeds limit (never buffers past it)."""
    declared = request.headers.get("content-length")
    if declared is not None and declared.isdigit() and int(declared) > limit:
        return None
    chunks: list[bytes] = []
    size = 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > limit:
            return None
        chunks.append(chunk)
    return b"".join(chunks)


@router.post(ROUTE)
async def solve_f5(
    request: Request, runtime: Annotated[F5Runtime, Depends(get_runtime)]
) -> JSONResponse:
    # PENDING_DECISION: the contract has no 413/415/406; all transport rejections
    # use 400 INVALID_ENVELOPE so the Backend's status/code table accepts them.
    if not _media_ok(request.headers.get("content-type"), accept=False):
        return _reject(
            AdapterError(
                400,
                "INVALID_ENVELOPE",
                "Content-Type must be application/json.",
                details=[detail("header.content-type", "application/json required")],
            )
        )
    if not _media_ok(request.headers.get("accept"), accept=True):
        return _reject(
            AdapterError(
                400,
                "INVALID_ENVELOPE",
                "Accept must allow application/json.",
                details=[detail("header.accept", "application/json required")],
            )
        )
    try:
        body = await _read_body(request, runtime.max_body_bytes)
    except ClientDisconnect:
        # The peer is gone: nothing can be delivered. Answer quietly instead of
        # letting Starlette log a traceback per aborted upload. No solver slot
        # has been taken yet.
        log.info("F5 client disconnected while uploading the body")
        return _reject(
            AdapterError(
                400,
                "INVALID_ENVELOPE",
                "Request body was not fully received.",
                details=[detail("body", "client disconnected")],
            )
        )
    if body is None:
        return _reject(
            AdapterError(
                400,
                "INVALID_ENVELOPE",
                f"Request body exceeds {runtime.max_body_bytes} bytes.",
                details=[detail("body", "request too large")],
            )
        )
    if not runtime.gate.try_enter():
        return await _busy(body, runtime)
    try:
        result = await anyio.to_thread.run_sync(_solve_bytes, body, runtime)
    except Exception:
        log.exception("F5 solve route failed")
        return _reject(internal("Unexpected optimizer failure."))
    finally:
        runtime.gate.leave()
    return _respond(result)


async def _busy(body: bytes, runtime: F5Runtime) -> JSONResponse:
    """429 OPTIMIZER_BUSY echoing the request correlation fields (Backend checks them).

    The solver never runs and no solver slot is taken. Correlation is recovered in
    two tiers, cheapest first, so that the echo does not depend on spare capacity:

    1. ``_prefix_correlation``: a hard-bounded scan of the first
       ``PREFIX_SCAN_BYTES`` bytes only (O(1) per request, independent of body
       size, no regex, no recursion). The Backend serialises the correlation
       fields before the large ``f5_input``, so this almost always succeeds.
    2. Only if the prefix lacks a field (e.g. unusual key order): the size-capped
       body is strictly parsed in a worker thread, at most ``busy_parse_gate``
       parses at a time. If that gate is full, or the body is not a JSON object,
       the 429 is still returned but with null correlation fields (the Backend
       then cannot treat it as a safe retry). This residual cannot be removed
       without unbounded work per rejected request.
    """
    error = AdapterError(
        429,
        "OPTIMIZER_BUSY",
        "Optimizer is at capacity; request was not accepted.",
        retryable=True,
    )
    echo = _prefix_correlation(body)
    if echo is None or len(echo) < len(ECHO_KEYS):
        full: dict[str, str] | None = None
        if runtime.busy_parse_gate.try_enter():
            try:
                full = await anyio.to_thread.run_sync(_correlation, body)
            except Exception:  # never turn an overload answer into a 500
                log.exception("F5 busy correlation parse failed")
            finally:
                runtime.busy_parse_gate.leave()
        # The strict parse is authoritative; the prefix result is only a fallback.
        echo = full if full is not None else echo
    return _respond(error_response(error, echo))


def _skip_ws(text: str, i: int) -> int:
    n = len(text)
    while i < n and text[i] in " \t\r\n":
        i += 1
    return i


def _prefix_correlation(raw: bytes) -> dict[str, str] | None:
    """Bounded best-effort read of the top-level correlation strings.

    Looks at no more than ``PREFIX_SCAN_BYTES`` bytes, walking the leading
    ``"key": scalar`` members of the top-level object and stopping at the first
    nested value, an unterminated token, or any syntax it does not recognise.
    Total work is linear in that fixed window (each step advances the cursor), so
    an attacker cannot make it cost more by sending a larger body. Strings are
    decoded with the stdlib JSON string scanner (escapes handled, control
    characters rejected). A repeated key makes the prefix untrustworthy, so
    nothing is returned (the strict parser then decides). Only whitelisted keys
    holding short strings are returned; it is not a validity check of the body.
    """
    window = raw[:PREFIX_SCAN_BYTES]
    try:
        text = window.decode("utf-8")
    except UnicodeDecodeError as error:
        # Forgive only a multi-byte character cut by the window boundary.
        if len(raw) > len(window) and error.start >= len(window) - 3:
            text = window[: error.start].decode("utf-8")
        else:
            return None
    n = len(text)
    i = _skip_ws(text, 0)
    if i >= n or text[i] != "{":
        return None
    i += 1
    found: dict[str, str] = {}
    seen: set[str] = set()
    while True:
        i = _skip_ws(text, i)
        if i >= n or text[i] != '"':
            break
        try:
            key, i = json_scanstring(text, i + 1, True)
        except ValueError:
            break
        i = _skip_ws(text, i)
        if i >= n or text[i] != ":":
            break
        i = _skip_ws(text, i + 1)
        if i >= n or text[i] in "{[":
            break  # nested value: not skipped, the scan ends here (bounded)
        value: str | None = None
        if text[i] == '"':
            try:
                value, i = json_scanstring(text, i + 1, True)
            except ValueError:
                break
        else:  # number / true / false / null: must end inside the window
            j = i
            while j < n and text[j] not in ",} \t\r\n":
                j += 1
            if j == i or j >= n:
                break
            i = j
        if key in seen:
            return None
        seen.add(key)
        if key in ECHO_KEYS and value is not None and len(value) <= MAX_ECHO_LEN:
            found[key] = value
        i = _skip_ws(text, i)
        if i < n and text[i] == ",":
            i += 1
            continue
        break
    return found


def _correlation(raw: bytes) -> dict[str, str] | None:
    """Strictly parse the body; return only well-formed top-level echo fields."""
    try:
        parsed = parse_json_body(raw)
    except AdapterError:
        return None
    if not isinstance(parsed, dict):
        return None
    return {
        key: value
        for key in ECHO_KEYS
        if isinstance(value := parsed.get(key), str) and len(value) <= MAX_ECHO_LEN
    }


def _solve_bytes(raw: bytes, runtime: F5Runtime) -> AdapterResponse:
    """Worker thread: parse JSON then run the adapter. Never raises."""
    try:
        parsed = parse_json_body(raw)
    except AdapterError as error:
        return error_response(error)
    return handle_solve(parsed, policy=runtime.policy, solver=runtime.solver)
