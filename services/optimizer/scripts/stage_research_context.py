"""Stage ONLY the pinned approved BASE CONTROL package for a Docker build or a mount.

Copies the 8 hash-pinned files that ``research_base.load_base`` reads into
``<out>/<RUN>`` (RUN = research_base.RUN, the BASE run directory) and then proves the
staged tree loads (manifest hash + every artifact hash). It never reads or writes
anything else under data/, never edits TV2 artifacts, and refuses a non-empty ``out``.

  python scripts/stage_research_context.py --repo-root ../.. --out <empty-dir>
"""

import argparse
import shutil
import sys
from pathlib import Path

SERVICE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVICE / "src"))

from bargelink_optimizer.research_base import RUN, load_base  # noqa: E402

FILES = (
    "manifest.json",
    "decision.json",
    "f5_input.json",
    "tv1_input.approved.json",
    "validation.json",
    "verification.json",
    "run_manifest.json",
    "preparation.json",
)


def stage(repo_root: Path, out: Path) -> list[Path]:
    load_base(repo_root)  # source must itself match the pinned hashes
    if out.exists() and any(out.iterdir()):
        raise SystemExit(f"refusing to write into non-empty directory: {out}")
    target = out / RUN
    target.mkdir(parents=True, exist_ok=True)
    written = []
    for name in FILES:
        shutil.copyfile(repo_root / RUN / name, target / name)
        written.append(target / name)
    load_base(out)  # the staged tree must verify on its own
    return written


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo-root", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    for path in stage(args.repo_root.resolve(), args.out.resolve()):
        print(path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
