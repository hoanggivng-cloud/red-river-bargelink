from datetime import UTC, datetime
from typing import Annotated

from fastapi import FastAPI, File, Form, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from bargelink_ocr.errors import ErrorBody, ErrorCode, OcrServiceError
from bargelink_ocr.limits import MAX_FILE_BYTES
from bargelink_ocr.logging_setup import quiet_content_loggers
from bargelink_ocr.matching import match_request
from bargelink_ocr.pipeline import check_file_id, process
from bargelink_ocr.schemas import (
    CONTRACT_VERSION,
    ExtractResponse,
    TravelTimeRequest,
    TravelTimeResponse,
    ValidateRequest,
    ValidateResponse,
)
from bargelink_ocr.validation import validate_fields

quiet_content_loggers()
app = FastAPI(title="BargeLink ocr (internal)")


def _error(code: ErrorCode, message: str, status: int) -> JSONResponse:
    body = ErrorBody(code=code, message=message)
    return JSONResponse(status_code=status, content=body.model_dump(mode="json"))


@app.exception_handler(OcrServiceError)
def _service_error(_: Request, exc: OcrServiceError) -> JSONResponse:
    return _error(exc.code, exc.message, exc.status_code)


@app.exception_handler(RequestValidationError)
def _bad_request(_: Request, __: RequestValidationError) -> JSONResponse:
    # Never echo the input back: it could contain document content.
    return _error(ErrorCode.INVALID_REQUEST, "Yêu cầu không hợp lệ.", 422)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/v1/extract", response_model=ExtractResponse)
def extract(
    file: Annotated[UploadFile, File()], file_id: Annotated[str, Form()]
) -> ExtractResponse:
    check_file_id(file_id)
    data = file.file.read(MAX_FILE_BYTES + 1)  # bounded read
    return process(data, file_id)


@app.post("/v1/travel-times", response_model=TravelTimeResponse)
def travel_times(body: TravelTimeRequest) -> TravelTimeResponse:
    """Pure computation over records sent by the caller; only confirmed count."""
    return match_request(body)


@app.post("/v1/validate", response_model=ValidateResponse)
def validate(body: ValidateRequest) -> ValidateResponse:
    result = validate_fields(body.extracted_fields, now=datetime.now(UTC))
    return ValidateResponse(
        contract_version=CONTRACT_VERSION,
        validation_errors=result.errors,
        suggestions=result.suggestions,
        can_confirm=result.can_confirm,
    )
