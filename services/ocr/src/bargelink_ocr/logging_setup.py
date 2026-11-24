"""Keep document content out of logs.

pdfminer (used by pdfplumber) logs the raw text of PDF content streams at DEBUG
level, which would put plates, driver and customer names into the logs if the
root logger were ever set to DEBUG. The service's own code never logs content;
this module pins the third-party loggers that could.
"""

from __future__ import annotations

import logging

CONTENT_LOGGERS = ("pdfminer", "pdfplumber", "PIL", "pypdfium2", "paddle", "ppocr")


def quiet_content_loggers() -> None:
    for name in CONTENT_LOGGERS:
        logging.getLogger(name).setLevel(logging.WARNING)
