"""CLI: python -m tools.synth_eir --seed 1 --count 5 --out .cache/synth"""

from __future__ import annotations

import argparse
from pathlib import Path

from tools.synth_eir.dataset import build


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--seed", type=int, required=True)
    p.add_argument("--count", type=int, required=True, help="number of samples")
    p.add_argument("--out", type=Path, required=True)
    p.add_argument(
        "--registry", action="store_true", help="also write sample_registry.csv"
    )
    p.add_argument(
        "--no-samples", action="store_true", help="write only ground truth + manifest"
    )
    args = p.parse_args()
    rows = build(
        args.out,
        args.seed,
        args.count,
        write_samples=not args.no_samples,
        write_registry=args.registry,
    )
    print(f"wrote {len(rows)} synthetic samples to {args.out}")


if __name__ == "__main__":
    main()
