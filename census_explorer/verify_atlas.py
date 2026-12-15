"""Offline checks for the December 2026 New York Hospital Atlas release."""

import argparse
from datetime import datetime
import hashlib
import json
from pathlib import Path, PurePosixPath
import re

from .config import REPO_ROOT


PAGES = "cbadae030766a6563163c81d77c20e5b3592936a"
CENSUS_PINS = REPO_ROOT / "docs/acs5_2023-release-ddac376b-inputs.sha256"
REGISTRY_SHA = "49ac415f4e4a34e800ad0620670a4da52e9e21c87def1b3069cb34c5b98f7179"
PEERS_SHA = "8801934fe0ae7a53189610dc63bf7502147ef4f5aa9ca3a2de0b2a835f566768"
DIGESTS_SHA = "683330eb46d67b06884a39cb7bc434c50f4199321eb3a7eb538aa1b302919342"
MAP_SHA = "09a345e45c41ce71ecc2941e8306b032951679612d8c903e68dabc82412e1d5f"
DIGESTS = "data/digests.json"
MANIFEST = "data/manifest.json"
PREVIEW = "hospitals/map.svg"


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def check(path, expected):
    if digest(path) != expected:
        raise ValueError(f"SHA-256 mismatch for {path}")


def verify_inputs(data, registry):
    """Check the two pinned catalogs before trusting the files they name."""
    pins = CENSUS_PINS.read_text("utf-8").splitlines()
    for line in pins:
        sha, name = line.split(maxsplit=1)
        check(data / name, sha)
    index = registry / "index.json"
    peers = registry / "peers/index.json"
    check(index, REGISTRY_SHA)
    check(peers, PEERS_SHA)
    for name, sha in json.loads(index.read_bytes())["files"].items():
        check(registry / name, sha)
    catalog = json.loads(peers.read_bytes())
    count = 0
    for dataset in catalog["datasets"].values():
        for part in dataset["periods"].values():
            check(peers.parent / part["file"], part["sha256"])
            count += 1
    return len(pins), count


def inventory(root):
    paths = set()
    for item in root.rglob("*"):
        rel = item.relative_to(root)
        if rel.parts[0] == ".git":
            continue
        if item.is_symlink():
            raise ValueError(f"Unexpected link {rel}")
        if item.is_file():
            paths.add(rel.as_posix())
    return paths


def compact(doc):
    return json.dumps(doc, separators=(",", ":")).encode("utf-8")


def compare(published, rebuilt):
    """Authenticate the reference and check the complete rebuild, including metadata."""
    check(published / DIGESTS, DIGESTS_SHA)
    catalog = json.loads((published / DIGESTS).read_bytes())
    # The historical inventory lists the SVG but omitted its checksum.
    expected = {**catalog["files"], PREVIEW: MAP_SHA}
    names = set(expected) | {DIGESTS, ".nojekyll"}
    if sorted(names) != catalog["inventory"]:
        raise ValueError("Reference digest coverage is incomplete")
    for root in (published, rebuilt):
        actual = inventory(root)
        if actual != names:
            raise ValueError(f"Inventory mismatch in {root}. Missing {sorted(names - actual)[:8]}, "
                             f"unexpected {sorted(actual - names)[:8]}")
        if (root / ".nojekyll").stat().st_size:
            raise ValueError(f"Expected empty .nojekyll in {root}")
    for name, sha in expected.items():
        check(published / name, sha)
        if name not in (MANIFEST, "index.html"):
            check(rebuilt / name, sha)

    # Reconstruct the only permitted changes and compare the actual bytes.
    manifest = json.loads((published / MANIFEST).read_bytes())
    raw = (rebuilt / MANIFEST).read_bytes()
    current = json.loads(raw)
    if datetime.fromisoformat(current["generated_at"]).tzinfo is None:
        raise ValueError("Missing time zone on build timestamp")
    if not re.fullmatch("[0-9a-f]{40}", current["site_code_revision"]):
        raise ValueError("Rebuild must record a clean Git commit")
    for key in ("generated_at", "site_code_revision"):
        manifest[key] = current[key]
    if compact(manifest) != raw:
        raise ValueError("Unexpected manifest change")
    old_sha = expected[MANIFEST]
    expected[MANIFEST] = hashlib.sha256(raw).hexdigest()
    html = (published / "index.html").read_bytes()
    marker = b'"data/manifest.json":"' + old_sha.encode() + b'"'
    if html.count(marker) != 1:
        raise ValueError("Expected one embedded manifest checksum")
    html = html.replace(marker, marker.replace(old_sha.encode(), expected[MANIFEST].encode()))
    expected["index.html"] = hashlib.sha256(html).hexdigest()
    check(rebuilt / "index.html", expected["index.html"])
    # The builder sorts paths by component (hospitals/ precedes hospitals.js).
    catalog["files"] = {key: expected[key] for key in sorted(expected, key=PurePosixPath)}
    if (rebuilt / DIGESTS).read_bytes() != compact(catalog):
        raise ValueError("Unexpected digest catalog change")
    return len(names), current["site_code_revision"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    inputs = commands.add_parser("inputs", help="Verify the local census and registry files")
    inputs.add_argument("--data-dir", type=Path, default=Path("data/census-release-pinned"))
    inputs.add_argument("--hospitals", type=Path, default=Path("artifacts/review/hospital-linkage/registry"))
    diff = commands.add_parser("compare", help=f"Compare a clean build to Pages {PAGES[:7]}")
    diff.add_argument("published", type=Path)
    diff.add_argument("rebuilt", type=Path)
    args = parser.parse_args()
    try:
        if args.action == "inputs":
            census, peers = verify_inputs(args.data_dir, args.hospitals)
            print(f"Verified {census} census files, the registry, certification and {peers} peer slices.")
        else:
            count, revision = compare(args.published, args.rebuilt)
            print(f"Verified {count} files against Pages {PAGES[:7]} at source {revision}.")
            print("Allowed differences cover build time, site revision, dependent hashes and SVG coverage.")
    except (OSError, ValueError, TypeError, KeyError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
