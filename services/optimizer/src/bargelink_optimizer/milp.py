"""Offline F5 entry point; public/production domain contract remains pending."""

from typing import Any

from bargelink_optimizer.f5_models import F5Input


def solve_plan(inp: F5Input, *, time_limit_ms: int = 60000) -> dict[str, Any]:
    from bargelink_optimizer.f5_offline import solve_offline

    return solve_offline(inp, time_limit_ms=time_limit_ms)
