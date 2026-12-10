"""F5Input facade for the TV2 data pipeline, over the CANONICAL F5 core.

No validation rules are defined here. `F5Input.model_validate` calls
`bargelink_optimizer.f5_input.validate_payload` (jsonschema + canonical structural
checks) and returns a read-only attribute view of the validated payload. Not a second
F5 model; no MILP, no HTTP. Retire when the TV2 pipeline consumes plain dicts from the
canonical core.
"""

import json
from importlib.resources import files

from bargelink_optimizer.f5_input import utc as _utc
from bargelink_optimizer.f5_input import validate_payload as _validate_payload

_TIME_FIELDS = {"ready_at", "cutoff_at", "departure_at", "arrival_at"}
_OPTIONAL_EMPTY = {"locks"}


class _View:
    """Read-only attribute access over a payload validated by the canonical F5 core.

    Performs NO validation and defines no F5 rules. It only exposes validated JSON as
    attributes, parses canonical UTC timestamps, and derives Shipment.count/teu
    (n20+n40, n20+2*n40).
    """

    __slots__ = ("_d",)

    def __init__(self, data):
        object.__setattr__(self, "_d", data)

    def __getattr__(self, name):
        data = object.__getattribute__(self, "_d")
        if name == "count" and "n20" in data:
            return data["n20"] + data["n40"]
        if name == "teu" and "n20" in data:
            return data["n20"] + 2 * data["n40"]
        if name in data:
            return _wrap(name, data[name])
        if name in _OPTIONAL_EMPTY:
            return ()
        raise AttributeError(name)

    def __setattr__(self, name, value):
        raise AttributeError("read-only view")


def _wrap(name, value):
    if isinstance(value, dict):
        return _View(value)
    if isinstance(value, list):
        return tuple(_wrap(name, item) for item in value)
    if name in _TIME_FIELDS and isinstance(value, str):
        return _utc(value)
    return value


class F5Input:
    """TV2 pipeline compatibility surface; validation is the canonical F5 core's."""

    @staticmethod
    def model_validate(payload):
        return _View(_validate_payload(payload, allow_synthetic=True))

    @staticmethod
    def model_validate_json(body):
        return F5Input.model_validate(json.loads(body))

    @staticmethod
    def model_json_schema():
        return json.loads(
            files("bargelink_optimizer")
            .joinpath("f5-input.schema.json")
            .read_text(encoding="utf-8")
        )
