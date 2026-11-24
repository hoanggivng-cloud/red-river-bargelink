"""Error codes returned by the internal OCR service (contract v0.2-proposed)."""

from enum import StrEnum

from pydantic import BaseModel, ConfigDict


class ErrorCode(StrEnum):
    UNSUPPORTED_MEDIA_TYPE = "UNSUPPORTED_MEDIA_TYPE"
    FILE_TOO_LARGE = "FILE_TOO_LARGE"
    TOO_MANY_PAGES = "TOO_MANY_PAGES"
    UNREADABLE_DOCUMENT = "UNREADABLE_DOCUMENT"
    OCR_ENGINE_UNAVAILABLE = "OCR_ENGINE_UNAVAILABLE"
    INVALID_REQUEST = "INVALID_REQUEST"


# HTTP status for each error code.
HTTP_STATUS: dict[ErrorCode, int] = {
    ErrorCode.UNSUPPORTED_MEDIA_TYPE: 400,
    ErrorCode.FILE_TOO_LARGE: 413,
    ErrorCode.TOO_MANY_PAGES: 413,
    ErrorCode.UNREADABLE_DOCUMENT: 422,
    ErrorCode.OCR_ENGINE_UNAVAILABLE: 503,
    ErrorCode.INVALID_REQUEST: 422,
}


class ErrorBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: ErrorCode
    message: str


class OcrServiceError(Exception):
    """Raised by the pipeline; the API layer converts it to ErrorBody."""

    def __init__(self, code: ErrorCode, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message

    @property
    def status_code(self) -> int:
        return HTTP_STATUS[self.code]
