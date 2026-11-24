"""Travel-time distribution per (destination, season, data label)  (F10, P1).

Statistics are only reported when there are enough samples; below
``min_samples`` the row says ``insufficient_data`` and carries no min/mode/max,
so nobody can mistake two points for a distribution. The "mode" is a crude
estimate (centre of the fullest histogram bin), not a fitted distribution.
"""

from __future__ import annotations

import math
import statistics
from collections import defaultdict

from bargelink_ocr.schemas import DataLabel, SummaryRow, TravelPair

MAX_BINS = 10


def _nearest_rank(ordered: list[float], q: float) -> float:
    rank = max(1, math.ceil(q / 100 * len(ordered)))
    return ordered[rank - 1]


def _histogram(values: list[float]) -> tuple[list[int], list[float]]:
    low, high = min(values), max(values)
    bins = max(1, min(MAX_BINS, math.ceil(math.sqrt(len(values)))))
    if high == low:
        return [len(values)], [low, high]
    width = (high - low) / bins
    edges = [low + i * width for i in range(bins)] + [high]
    counts = [0] * bins
    for v in values:
        counts[min(int((v - low) / width), bins - 1)] += 1
    return counts, edges


def summarize_pairs(pairs: list[TravelPair], min_samples: int) -> list[SummaryRow]:
    groups: dict[tuple[str, str | None, DataLabel], list[float]] = defaultdict(list)
    for p in pairs:
        groups[(p.dest_issuer, p.season, p.data_label)].append(p.travel_hours)
    rows: list[SummaryRow] = []
    for (dest, season, label), hours in sorted(
        groups.items(), key=lambda kv: (kv[0][0], kv[0][1] or "", kv[0][2].value)
    ):
        n = len(hours)
        if n < min_samples:
            rows.append(
                SummaryRow(
                    dest_issuer=dest,
                    season=season,
                    data_label=label,
                    n=n,
                    insufficient_data=True,
                )
            )
            continue
        ordered = sorted(hours)
        counts, edges = _histogram(ordered)
        fullest = counts.index(max(counts))
        rows.append(
            SummaryRow(
                dest_issuer=dest,
                season=season,
                data_label=label,
                n=n,
                insufficient_data=False,
                min_hours=ordered[0],
                mode_hours=round((edges[fullest] + edges[fullest + 1]) / 2, 4),
                max_hours=ordered[-1],
                median_hours=round(statistics.median(ordered), 4),
                p95_hours=_nearest_rank(ordered, 95),
                histogram=counts,
                histogram_edges=[round(e, 4) for e in edges],
            )
        )
    return rows
