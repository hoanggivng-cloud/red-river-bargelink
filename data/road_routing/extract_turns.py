"""Extract only restrictions from the hash-verified original local PBF, offline."""

import argparse
import hashlib
import json
from pathlib import Path

import osmium

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "data/research/road-access-v1-2026-11-23/evidence/pbf-turn-relations.json"


class Turns(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.items = []

    def relation(self, relation):
        tags = dict(relation.tags)
        if tags.get("type", "").startswith("restriction") or any(
            key.startswith("restriction") for key in tags
        ):
            self.items.append(
                {
                    "relation_id": str(relation.id),
                    "tags": tags,
                    "members": [
                        {
                            "type": member.type,
                            "ref": str(member.ref),
                            "role": member.role,
                        }
                        for member in relation.members
                    ],
                }
            )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--pbf", type=Path, default=Path("E:/BargeLink_OSM/corridor.osm.pbf")
    )
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    meta = json.loads(
        (ROOT / "data/road_routing/evidence/graph_manifest.json").read_text(
            encoding="utf-8"
        )
    )
    with args.pbf.open("rb") as handle:
        actual = hashlib.file_digest(handle, "sha256").hexdigest()
    if actual != meta["pbf"]["sha256"]:
        raise ValueError(
            "Original PBF mismatch; refusing to substitute another extract"
        )
    handler = Turns()
    handler.apply_file(str(args.pbf))
    result = {
        "source": "E:/BargeLink_OSM/corridor.osm.pbf",
        "source_sha256": actual,
        "relations": handler.items,
    }
    content = (json.dumps(result, indent=2) + "\n").encode("utf-8")
    if args.check:
        if OUT.read_bytes() != content:
            raise ValueError("Frozen PBF turn extraction differs")
    else:
        OUT.write_bytes(content)
    print(
        json.dumps(
            {
                "check": args.check,
                "relations": len(handler.items),
                "source_sha256": actual,
            }
        )
    )


if __name__ == "__main__":
    main()
