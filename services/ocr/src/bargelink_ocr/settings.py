"""Values that change without code changes: nodes, enums, bounds, ROI, plan.

Directory: ``BARGELINK_OCR_CONFIG_DIR`` (default: ``services/ocr/config``).
Planned containers: ``BARGELINK_OCR_PLANNED_FILE`` (default:
``services/ocr/fixtures/planned_containers.json``); TV1 will replace it with an
API later. Config files are read once; the plan is re-read when it changes.
"""

from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

_ROOT = Path(__file__).resolve().parents[2]


def config_dir() -> Path:
    return Path(os.environ.get("BARGELINK_OCR_CONFIG_DIR", _ROOT / "config"))


def _load(name: str) -> dict[str, Any]:
    return dict(json.loads((config_dir() / name).read_text(encoding="utf-8")))


@dataclass(frozen=True)
class Event:
    node_kind: str  # GATE | BERTH
    facility_type: str  # ICD | PORT
    role: str  # origin | destination
    pattern: re.Pattern[str]


@dataclass(frozen=True)
class Nodes:
    facilities: dict[str, str]  # facility code -> ICD | PORT
    node_ids: dict[tuple[str, str], str]  # (facility, kind) -> node_id
    events: dict[str, Event]

    def node_id(self, facility: str | None, event: str | None) -> str | None:
        if facility is None or event is None or event not in self.events:
            return None
        return self.node_ids.get((facility, self.events[event].node_kind))


@lru_cache(maxsize=1)
def nodes() -> Nodes:
    raw = _load("nodes.json")
    return Nodes(
        facilities={k: v["type"] for k, v in raw["facilities"].items()},
        node_ids={(n["facility"], n["kind"]): n["node_id"] for n in raw["nodes"]},
        events={
            name: Event(
                e["node_kind"],
                e["facility_type"],
                e["role"],
                re.compile(e["pattern"]),
            )
            for name, e in raw["events"].items()
        },
    )


@lru_cache(maxsize=1)
def seasons() -> tuple[str, ...]:
    return tuple(_load("enums.json")["season"])


@lru_cache(maxsize=1)
def data_statuses() -> tuple[str, ...]:
    """Weakest first: a pair takes the weakest status of its two receipts."""
    return tuple(_load("enums.json")["data_status_weakest_first"])


@dataclass(frozen=True)
class TransitBounds:
    status: str
    min_hours: float
    max_hours: float
    min_samples: int


@lru_cache(maxsize=1)
def transit_bounds() -> TransitBounds:
    raw = _load("transit_bounds.json")
    return TransitBounds(
        raw["status"],
        float(raw["min_hours"]),
        float(raw["max_hours"]),
        int(raw["min_samples"]),
    )


def roi_enabled() -> bool:
    """Skip-rows shortcut for the synthetic layout; off by default (TV3-OCR-01).

    Row indices belong to one team-designed layout. On any other layout the shortcut
    silently skips lines (vehicle, a second container number). Measured on 30
    scans/photos: full-page recognition costs ~+0.35 s p50, p95 unchanged.
    """
    return os.environ.get("BARGELINK_OCR_ROI", "0") == "1"


@lru_cache(maxsize=1)
def roi_rows() -> tuple[int, ...]:
    return tuple(_load("roi.json")["template_rows"])


def planned_file() -> Path:
    default = _ROOT / "fixtures" / "planned_containers.json"
    return Path(os.environ.get("BARGELINK_OCR_PLANNED_FILE", default))


_plan_cache: tuple[tuple[str, int], frozenset[str]] | None = None


def planned_containers() -> frozenset[str] | None:
    """Known containers, or None when the list cannot be read."""
    global _plan_cache
    path = planned_file()
    try:
        key = (str(path), path.stat().st_mtime_ns)
        if _plan_cache is None or _plan_cache[0] != key:
            raw = json.loads(path.read_text(encoding="utf-8"))
            _plan_cache = (key, frozenset(raw["containers"]))
    except (OSError, ValueError, KeyError, TypeError):
        return None
    return _plan_cache[1]


def reset_cache() -> None:
    """For tests that point the service at another config directory."""
    global _plan_cache
    _plan_cache = None
    for fn in (nodes, seasons, data_statuses, transit_bounds, roi_rows):
        fn.cache_clear()
