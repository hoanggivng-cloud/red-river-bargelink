"""Convert F10 ``summary[]`` rows into the time-distribution format for TV1.

Pure function; it does not call the optimizer/simulation. Rows without enough
samples are skipped (no parameters are invented), as are rows with no season.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from bargelink_ocr.schemas import SummaryRow

FORMAT_VERSION = "0.1.0"
SOURCE = "ocr-f10"


def to_time_distributions(
    rows: list[SummaryRow], computed_at: datetime | None = None
) -> list[dict[str, Any]]:
    stamp = (computed_at or datetime.now(UTC)).astimezone(UTC)
    out: list[dict[str, Any]] = []
    for row in rows:
        if row.insufficient_data or row.season is None:
            continue
        assert row.min_hours is not None and row.max_hours is not None
        assert row.mode_hours is not None
        assert row.histogram is not None and row.histogram_edges is not None
        edges = row.histogram_edges
        out.append(
            {
                "contract_version": FORMAT_VERSION,
                "leg": {
                    "from": row.origin_node,
                    "to": row.dest_node,
                    "mode": row.mode.value,
                },
                "season": row.season,
                "dist_type": "TRIANGULAR",
                "params": {
                    "min_h": row.min_hours,
                    # a bin centre can fall just outside the data: clamp it
                    "mode_h": min(max(row.mode_hours, row.min_hours), row.max_hours),
                    "max_h": row.max_hours,
                },
                "histogram": [
                    {"lo_h": edges[i], "hi_h": edges[i + 1], "count": count}
                    for i, count in enumerate(row.histogram)
                ],
                "n_samples": row.n,
                "data_status": row.data_status,
                "source": SOURCE,
                "computed_at": stamp.strftime("%Y-%m-%dT%H:%M:%SZ"),
            }
        )
    return out
