"""Run this checkout's offline CLI without relying on another editable install."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from bargelink_optimizer.f5_cli import main  # noqa: E402

if __name__ == "__main__":
    raise SystemExit(main())
