"""F4 HTTP adapter: POST /v1/breakeven (contract f4.1, internal, NestJS only).

Domain outcomes -> 200; rejected input -> 422 with the contract error body;
unexpected failures -> 500 INTERNAL_ERROR. No DB/CSV access, no source lookup.
"""

from __future__ import annotations

import json
import logging
import os
from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from bargelink_optimizer.breakeven import (
    CONTRACT_VERSION,
    MAX_BODY_BYTES,
    BreakevenInputError,
    calculate_breakeven,
    parse_input,
)

ENV_ALLOW_SYNTHETIC = "OPTIMIZER_ALLOW_SYNTHETIC"

ERROR_MESSAGES = {
    "INVALID_INPUT": "Dữ liệu đầu vào không hợp lệ.",
    "COST_UNIT_MISMATCH": "Đơn vị không khớp basis.",
    "DUPLICATE_COST_ITEM": "Khoản phí bị khai trùng.",
    "UNSUPPORTED_VERSION": "Phiên bản contract không được hỗ trợ.",
    "SYNTHETIC_NOT_ALLOWED": "Dữ liệu mô phỏng chưa được cho phép.",
    "INTERNAL_ERROR": "Lỗi nội bộ optimizer.",
}

log = logging.getLogger(__name__)
router = APIRouter()


def env_allows_synthetic() -> bool:
    return os.environ.get(ENV_ALLOW_SYNTHETIC) == "true"


def _reject_constant(name: str) -> Any:
    raise ValueError(f"{name} is not valid JSON")


def error_body(raw: object, code: str, details: dict[str, Any]) -> dict[str, Any]:
    request_id = raw.get("request_id") if isinstance(raw, dict) else None
    return {
        "contract_version": CONTRACT_VERSION,
        "request_id": request_id if isinstance(request_id, str) else None,
        "status": "ERROR",
        "code": code,
        "message": ERROR_MESSAGES[code],
        "missing_inputs": [],
        "details": details,
    }


def handle_breakeven(
    body: bytes, *, allow_synthetic: bool
) -> tuple[int, dict[str, Any]]:
    """Return (HTTP status, JSON body) for a raw request body."""
    raw: object = None
    try:
        if len(body) > MAX_BODY_BYTES:
            reason = f"body exceeds {MAX_BODY_BYTES} bytes"
            raise BreakevenInputError(
                "INVALID_INPUT", reason, {"field": None, "reason": reason}
            )
        try:
            raw = json.loads(body, parse_constant=_reject_constant)
        except ValueError as exc:  # includes UnicodeDecodeError
            reason = "body is not valid JSON"
            raise BreakevenInputError(
                "INVALID_INPUT", reason, {"field": None, "reason": reason}
            ) from exc
        result = calculate_breakeven(parse_input(raw), allow_synthetic=allow_synthetic)
        return 200, result.to_dict()
    except BreakevenInputError as exc:
        return 422, error_body(raw, exc.code, exc.details)
    except Exception:
        log.exception("F4 breakeven failed")
        return 500, error_body(raw, "INTERNAL_ERROR", {})


@router.post("/v1/breakeven")
async def breakeven(request: Request) -> JSONResponse:
    status, payload = handle_breakeven(
        await request.body(), allow_synthetic=env_allows_synthetic()
    )
    return JSONResponse(payload, status_code=status)
