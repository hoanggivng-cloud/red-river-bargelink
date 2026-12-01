"""Download explicitly selected public sources, retaining original bytes and UTC.
No crawling or robots bypass. Run with repo root as working directory.
"""

import argparse
import hashlib
import json
import urllib.request
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import urlsplit
from urllib.robotparser import RobotFileParser

OUT = Path(__file__).resolve().parent
UA = "RedRiverBargeLink-TV2-PublicTariffResearch/1.0"


def now():
    return datetime.now(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def fetch(url):
    request = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(request, timeout=60) as response:
        return (
            response.read(),
            response.status,
            response.geturl(),
            response.headers.get("Content-Type", ""),
        )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("name")
    parser.add_argument("url")
    args = parser.parse_args()
    if Path(args.name).name != args.name:
        raise ValueError("Evidence filename must be a basename")
    domain = urlsplit(args.url)
    robots_url = f"{domain.scheme}://{domain.netloc}/robots.txt"
    record = {"url": args.url, "attempted_at_utc": now(), "robots_url": robots_url}
    try:
        robots_body, robots_status, _, _ = fetch(robots_url)
        record["robots_status"] = robots_status
        policy = RobotFileParser(robots_url)
        policy.parse(robots_body.decode("utf-8", errors="replace").splitlines())
        record["robots_allowed"] = policy.can_fetch(UA, args.url)
        if not record["robots_allowed"]:
            raise ValueError("robots.txt disallows requested source")
        robots_path = OUT / "evidence" / (domain.netloc + "-robots.txt")
        if robots_path.exists() and robots_path.read_bytes() != robots_body:
            raise ValueError("Robots snapshot changed; review before replacing")
        robots_path.write_bytes(robots_body)
        body, status, final_url, content_type = fetch(args.url)
        path = OUT / "evidence" / args.name
        if path.exists() and path.read_bytes() != body:
            raise ValueError(
                "Evidence already exists with different bytes; use new version"
            )
        path.write_bytes(body)
        record.update(
            accessed_at=now(),
            http_status=status,
            final_url=final_url,
            content_type=content_type,
            size_bytes=len(body),
            evidence_file=path.relative_to(Path.cwd()).as_posix(),
            sha256=hashlib.sha256(body).hexdigest(),
        )
    except (OSError, ValueError) as exc:
        record.update(error=str(exc), failed_at_utc=now())
    manifest_path = OUT / "acquisition.json"
    records = (
        json.loads(manifest_path.read_text(encoding="utf-8"))
        if manifest_path.exists()
        else []
    )
    records.append(record)
    manifest_path.write_text(
        json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps(record, ensure_ascii=False))
    if "error" in record:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
