"""Upload limits (contract v0.3-proposed). Callers may not raise them."""

MAX_FILE_BYTES = 10 * 1024 * 1024
MAX_PDF_PAGES = 10
MAX_IMAGE_PIXELS = 25_000_000
MAX_TRAVEL_RECORDS = 10_000
# A PDF page with at least this many text characters counts as having a text layer.
MIN_TEXT_CHARS_PER_PAGE = 20
