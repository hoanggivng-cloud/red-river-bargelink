"""Dependency-free SVG charts for the F7 report (grouped bars, light surface).

Series colours are the fixed Okabe-Ito order per method, never cycled. Identity is
also carried by the legend and per-bar <title> text, not by colour alone.
"""

from html import escape
from math import log10
from pathlib import Path
from typing import Any

from bargelink_optimizer.f7_benchmark import METHODS

COLORS = {
    "F5_MILP": "#0072B2",
    "ALL_ROAD": "#D55E00",
    "ALL_MULTIMODAL": "#009E73",
    "GREEDY": "#E69F00",
}
INK, MUTED, GRID, SURFACE = "#1f2328", "#59636e", "#d0d7de", "#ffffff"
W, H, LEFT, RIGHT, TOP, BOTTOM = 760, 440, 70, 20, 64, 92


def _ticks(lo: float, hi: float, log: bool) -> list[float]:
    if log:
        return [10.0**e for e in range(int(lo), int(hi) + 1)]
    step = 10.0 ** (len(str(int(hi))) - 1) if hi >= 1 else 0.1
    for m in (1, 2, 2.5, 5, 10):
        if hi / (step * m / 10) <= 6:
            step = step * m / 10
            break
    n = int(hi / step) + 1
    return [round(i * step, 10) for i in range(n + 1)]


def bar_chart(
    title: str,
    ylabel: str,
    categories: list[str],
    series: dict[str, list[float | None]],
    *,
    ranges: dict[str, list[tuple[float, float] | None]] | None = None,
    log: bool = False,
    note: str = "",
    percent_axis: bool = False,
) -> str:
    """Grouped bars; ``None`` is drawn as an explicit 'n/a' (no plan), never zero."""
    values = [v for vs in series.values() for v in vs if v is not None]
    for rs in (ranges or {}).values():
        values += [x for r in rs if r for x in r]
    if not values:
        values = [1.0]
    if log:
        lo = float(int(log10(max(min(values), 1e-9)) // 1))
        hi = float(int(log10(max(values)) // 1) + 1)
        scale = lambda v: (log10(max(v, 10.0**lo)) - lo) / (hi - lo)  # noqa: E731
        ticks = _ticks(lo, hi, True)
    else:
        ymin = min(0.0, min(values))
        ymax = 100.0 if percent_axis and max(values) <= 100 else max(values) * 1.08
        ymax = ymax or 1.0
        ticks = _ticks(ymin, ymax, False)
        top = max(ticks[-1], ymax)
        scale = lambda v: (v - ymin) / (top - ymin)  # noqa: E731
        ticks = [t for t in ticks if t <= top + 1e-9]
    pw, ph = W - LEFT - RIGHT, H - TOP - BOTTOM
    y = lambda v: TOP + ph * (1 - scale(v))  # noqa: E731
    out = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" '
        f'role="img" aria-label="{escape(title)}" font-family="sans-serif">',
        f"<title>{escape(title)}</title>",
        f'<rect width="{W}" height="{H}" fill="{SURFACE}"/>',
        f'<text x="{LEFT}" y="24" font-size="15" font-weight="600" fill="{INK}">'
        f"{escape(title)}</text>",
        f'<text x="{LEFT}" y="42" font-size="11" fill="{MUTED}">'
        "SYNTHETIC benchmark - not real economics</text>",
    ]
    for t in ticks:
        label = f"{t:g}" if not percent_axis else f"{t:g}%"
        out.append(
            f'<line x1="{LEFT}" x2="{W - RIGHT}" y1="{y(t):.1f}" y2="{y(t):.1f}" '
            f'stroke="{GRID}" stroke-width="1"/>'
            f'<text x="{LEFT - 6}" y="{y(t) + 4:.1f}" font-size="11" '
            f'text-anchor="end" fill="{MUTED}">{label}</text>'
        )
    out.append(
        f'<text transform="translate(16 {TOP + ph / 2}) rotate(-90)" font-size="11" '
        f'text-anchor="middle" fill="{MUTED}">{escape(ylabel)}</text>'
    )
    names = list(series)
    group_w = pw / len(categories)
    bar_w = min(26.0, group_w * 0.8 / len(names) - 2)
    base = y(0) if not log else TOP + ph
    for ci, cat in enumerate(categories):
        gx = LEFT + group_w * ci + group_w / 2 - (bar_w + 2) * len(names) / 2
        for si, name in enumerate(names):
            v = series[name][ci]
            x = gx + si * (bar_w + 2)
            color = COLORS.get(name, MUTED)
            if v is None:
                out.append(
                    f'<text x="{x + bar_w / 2:.1f}" y="{base - 4:.1f}" font-size="9" '
                    f'text-anchor="middle" fill="{MUTED}">n/a</text>'
                    f"<title>{escape(name)} {escape(cat)}: no feasible plan</title>"
                )
                continue
            top_y = min(y(v), base)
            height = max(abs(base - y(v)), 1.0)
            out.append(
                f'<rect x="{x:.1f}" y="{top_y:.1f}" width="{bar_w:.1f}" '
                f'height="{height:.1f}" rx="3" fill="{color}" stroke="{SURFACE}" '
                f'stroke-width="1"><title>{escape(name)} {escape(cat)}: {v:.4g}'
                "</title></rect>"
            )
            rng = (ranges or {}).get(name, [None] * len(categories))[ci]
            if rng:
                cx = x + bar_w / 2
                out.append(
                    f'<path d="M{cx:.1f} {y(rng[0]):.1f}V{y(rng[1]):.1f}'
                    f'M{cx - 3:.1f} {y(rng[0]):.1f}h6M{cx - 3:.1f} {y(rng[1]):.1f}h6" '
                    f'stroke="{INK}" stroke-width="1" fill="none"/>'
                )
        out.append(
            f'<text x="{LEFT + group_w * ci + group_w / 2:.1f}" y="{H - BOTTOM + 18}" '
            f'font-size="12" text-anchor="middle" fill="{INK}">{escape(cat)}</text>'
        )
    lx = LEFT
    for name in names:
        out.append(
            f'<rect x="{lx}" y="{H - 52}" width="12" height="12" rx="2" '
            f'fill="{COLORS.get(name, MUTED)}"/>'
            f'<text x="{lx + 17}" y="{H - 42}" font-size="11" fill="{INK}">'
            f"{escape(name)}</text>"
        )
        lx += 17 + 8 * len(name) + 20
    if note:
        out.append(
            f'<text x="{LEFT}" y="{H - 20}" font-size="10" fill="{MUTED}">'
            f"{escape(note)}</text>"
        )
    out.append("</svg>\n")
    return "\n".join(out)


def _grid(
    summary: list[dict[str, Any]], key: str, methods: tuple[str, ...]
) -> tuple[list[str], dict[str, list[float | None]]]:
    sizes = sorted({r["n_lots"] for r in summary})
    by = {(r["n_lots"], r["method"]): r for r in summary}
    cats = [f"{n} lots" for n in sizes]
    data = {
        m: [by[n, m][key] if (n, m) in by else None for n in sizes] for m in methods
    }
    return cats, data


def write_charts(
    summary: list[dict[str, Any]], out_dir: Path, *, label: str = ""
) -> list[Path]:
    """Render the five report charts from one suite's aggregated summary."""
    tag = f" - {label}" if label else ""
    out_dir.mkdir(parents=True, exist_ok=True)
    baselines = tuple(m for m in METHODS if m != "F5_MILP")
    charts: dict[str, str] = {}

    cats, _ = _grid(summary, "n_lots", baselines)
    sizes = sorted({r["n_lots"] for r in summary})
    by = {(r["n_lots"], r["method"]): r for r in summary}
    mean = {
        m: [by[n, m]["f5_saving_vs_method_pct_mean"] for n in sizes] for m in baselines
    }
    span = {
        m: [
            None
            if by[n, m]["f5_saving_vs_method_pct_min"] is None
            else (
                by[n, m]["f5_saving_vs_method_pct_min"],
                by[n, m]["f5_saving_vs_method_pct_max"],
            )
            for n in sizes
        ]
        for m in baselines
    }
    charts["f7_f5_savings.svg"] = bar_chart(
        "F5 expected-cost saving versus each baseline" + tag,
        "saving of F5 (%), mean with min-max",
        cats,
        mean,
        ranges=span,
        note="Paired instances per size (F5 vs ROAD / MULTIMODAL / GREEDY): "
        + "; ".join(
            f"{n}: " + "/".join(str(by[n, m]["f5_paired"]) for m in baselines)
            for n in sizes
        ),
    )
    c, d = _grid(summary, "feasibility_rate", METHODS)
    charts["f7_feasibility.svg"] = bar_chart(
        "Validator-approved plans per method" + tag,
        "share of instances feasible",
        c,
        {m: [None if v is None else v * 100 for v in vs] for m, vs in d.items()},
        percent_axis=True,
        note="A missing plan is not always infeasibility: see failure classes in CSV.",
    )
    c, d = _grid(summary, "runtime_s_median", METHODS)
    charts["f7_runtime.svg"] = bar_chart(
        "Median runtime (log scale)" + tag,
        "seconds",
        c,
        d,
        log=True,
        note="Wall-clock on one machine; F5 includes its independent validation.",
    )
    c, d = _grid(summary, "barge_teu_share_mean", METHODS)
    charts["f7_barge_share.svg"] = bar_chart(
        "Share of TEU moved by barge (feasible plans)" + tag,
        "barge TEU share (%)",
        c,
        {m: [None if v is None else v * 100 for v in vs] for m, vs in d.items()},
        percent_axis=True,
    )
    c, d = _grid(summary, "trip_utilization_mean", METHODS)
    charts["f7_trip_utilization.svg"] = bar_chart(
        "Load factor of opened barge trips (feasible plans)" + tag,
        "opened capacity used (%)",
        c,
        {m: [None if v is None else v * 100 for v in vs] for m, vs in d.items()},
        percent_axis=True,
        note="n/a: ALL_ROAD opens no trips, or no feasible plan existed.",
    )
    paths = []
    for name, svg in charts.items():
        path = out_dir / name
        path.write_text(svg, encoding="utf-8", newline="\n")
        paths.append(path)
    return paths
