"""Reproduce recovered bytes; accept only immutable historical SHA256 matches.

Writes no protected source file. ZIP timestamps are fixed packaging metadata,
not evidence acquisition dates. Fresh HTTP evidence has its own acquisition.json.
"""

import argparse
import difflib
import hashlib
import io
import json
import subprocess
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = Path(__file__).resolve().parent
COMMIT = "6a98e5e101cdfad31eff0bcea2d3ad1d470dbfc7"


def digest(body):
    return hashlib.sha256(body).hexdigest()


def git_body(name):
    return subprocess.check_output(["git", "show", COMMIT + ":" + name], cwd=ROOT)


def html_candidates(old, fresh):
    original_lines, template_lines = (
        old.splitlines(keepends=True),
        fresh.splitlines(keepends=True),
    )

    def text(line):
        return line.rstrip(b"\r\n")

    def ending(line):
        return line[len(text(line)) :]

    if len(original_lines) == len(template_lines):
        yield b"".join(
            text(a) + ending(b) for a, b in zip(original_lines, template_lines)
        )
    for fallback in (b"\n", b"\r\n"):
        endings = [fallback] * len(original_lines)
        matcher = difflib.SequenceMatcher(
            None,
            [text(x) for x in original_lines],
            [text(x) for x in template_lines],
            autojunk=False,
        )
        for tag, i, j, k, end in matcher.get_opcodes():
            if tag == "equal" or j - i == end - k:
                for ai, bi in zip(range(i, j), range(k, end)):
                    endings[ai] = ending(template_lines[bi])
        yield b"".join(text(line) + eol for line, eol in zip(original_lines, endings))


def build():
    rows = json.loads((OUT / "recovery_inventory.json").read_text(encoding="utf-8"))
    additional = json.loads(
        (OUT / "additional_recovery_inventory.json").read_text(encoding="utf-8")
    )
    initial = rows
    rows = [*rows, *additional]
    bodies = {}
    for row in rows:
        name, expected = row["file"], row["historical_sha256"]
        if name == "AGENTS.md":
            body = subprocess.check_output(
                ["git", "cat-file", "blob", "ff4f1128ba5434e68255e38493c3a639edfd189d"],
                cwd=ROOT,
            )
        else:
            original = git_body(name)
            if row["classification"] == "CHECKOUT_EOL_ONLY":
                body = original.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
            elif name.endswith(".html"):
                fresh = (OUT / "evidence" / Path(name).name).read_bytes()
                body = next(
                    (
                        value
                        for value in html_candidates(original, fresh)
                        if digest(value) == expected
                    ),
                    None,
                )
            else:
                body = (
                    b"\xef\xbb\xbf"
                    + json.dumps(json.loads(original), indent=2).encode()
                    + b"\r\n"
                )
        if body is None or digest(body) != expected:
            raise ValueError("No authenticated original: " + name)
        bodies[name] = body
    order = [
        row["file"]
        for row in initial
        if row.get("classification") == "CHECKOUT_EOL_ONLY"
    ]
    order.append("AGENTS.md")
    order += [
        row["file"] for row in initial if row.get("classification") == "UNEXPLAINED"
    ]
    order += [row["file"] for row in additional]
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for name in order:
            info = zipfile.ZipInfo(name)
            info.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(info, bodies[name])
    return buffer.getvalue(), bodies


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    content, bodies = build()
    if args.check:
        if (OUT / "recovered_originals.zip").read_bytes() != content:
            raise ValueError("Recovered ZIP differs")
    else:
        (OUT / "recovered_originals.zip").write_bytes(content)
    print(
        json.dumps(
            {
                "check": args.check,
                "verified_originals": len(bodies),
                "zip_sha256": digest(content),
                "protected_files_written": 0,
            }
        )
    )


if __name__ == "__main__":
    main()
