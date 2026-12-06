"""Stage ONLY the pinned approved BASE CONTROL package for a Docker build or a mount.

Copies the 8 hash-pinned files that ``research_base.load_base`` reads into
``<out>/<RUN>`` (RUN = research_base.RUN, the BASE run directory) and then proves the
staged tree loads (manifest hash + every artifact hash). It never reads or writes
anything else under data/, never edits TV2 artifacts, and refuses a non-empty ``out``.

  python scripts/stage_research_context.py --repo-root ../.. --out <empty-dir>

Docker (target ``with-research``) additionally needs a content-bound identity of the
staged tree, because BuildKit's cache key for ``COPY --from=<named context>`` does not
include the context's content (TV1-06J). ``--tree-id DIR`` prints that identity;
``--verify DIR --expect-tree-id ID`` is what the image build runs after the COPY:

  python scripts/stage_research_context.py --tree-id <staged-dir>
  python scripts/stage_research_context.py --verify /srv/research --expect-tree-id <id>
"""

import argparse
import hashlib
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


def tree_id(root: Path) -> str:
    """SHA-256 over the sorted (relative path, file SHA-256) pairs under root."""
    h = hashlib.sha256()
    for path in sorted(p for p in root.rglob("*") if p.is_file()):
        rel = path.relative_to(root).as_posix()
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        h.update(f"{rel}\0{digest}\n".encode())
    return h.hexdigest()


def verify(root: Path, expected_tree_id: str) -> str:
    """Fail unless root holds EXACTLY the 8 pinned files with the expected identity."""
    entries = list(root.rglob("*"))
    if any(p.is_symlink() for p in entries):
        raise SystemExit("research tree must not contain symlinks")
    files = sorted(p.relative_to(root).as_posix() for p in entries if p.is_file())
    allowed = sorted((Path(RUN) / name).as_posix() for name in FILES)
    if files != allowed:
        raise SystemExit(f"research tree must hold exactly the pinned files: {files}")
    got = tree_id(root)
    if got != expected_tree_id:
        raise SystemExit(
            f"research tree id mismatch: want {expected_tree_id} got {got}"
        )
    load_base(root)  # manifest hash + every artifact hash (pinned in research_base)
    return got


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
    parser.add_argument("--repo-root", type=Path)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--tree-id", type=Path, metavar="DIR")
    parser.add_argument("--verify", type=Path, metavar="DIR")
    parser.add_argument("--expect-tree-id")
    args = parser.parse_args(argv)
    if args.tree_id is not None:
        print(tree_id(args.tree_id.resolve()))
        return 0
    if args.verify is not None:
        if not args.expect_tree_id:
            parser.error("--verify requires --expect-tree-id")
        print(verify(args.verify.resolve(), args.expect_tree_id))
        return 0
    if args.repo_root is None or args.out is None:
        parser.error("--repo-root and --out are required to stage")
    for path in stage(args.repo_root.resolve(), args.out.resolve()):
        print(path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
