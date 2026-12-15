"""Offline reconstruction of the pinned public release. Never reads local input caches."""
import argparse
import csv
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
DIRECTORY = "cbadae030766a6563163c81d77c20e5b3592936a"
ARCHIVE = "283395f9042519fd3936c778faf6c8516f23551a"
REPORTS = "1b35bec4fb6bc3dddf13ab7eccaadf8c02f3a7c5"
GENERATOR = "656e32e20b2546982c0ad2615cc08934d70c07ee"
APPS = "3ef6bc9c17ef901a09e18611aeaf742edb0cbeb0"
RELEASE = "f14778b0fc83c0294f7f52538ded038a501c2909"
HCRIS = "bde32414133a7b4ae0bb092654f805ad9d20335764cb4f91feeb4ca129c4e782"


def git(*args):
    try:
        return subprocess.check_output(
            ["git", "-C", str(ROOT), "-c", "core.autocrlf=false", *args],
            env={**os.environ, "GIT_NO_LAZY_FETCH": "1", "GIT_NO_REPLACE_OBJECTS": "1"})
    except subprocess.CalledProcessError as exc:
        raise SystemExit("Cannot read pinned Git history. See docs/platform/BASELINE.md for full clone instructions.") from exc


def unpack(revision, folder, *paths):
    with ZipFile(io.BytesIO(git("archive", "--format=zip", revision, "--", *paths))) as archive:
        archive.extractall(folder)


def read(path):
    return json.loads(path.read_bytes())


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def verify_tree(site, revision):
    """Compare all file names and original Git blobs, including files outside digests.json."""
    expected = {}
    for line in git("ls-tree", "-rz", revision).decode().split("\0"):
        if not line:
            continue
        mode, kind, oid, name = line.split(maxsplit=3)
        if mode != "100644" or kind != "blob":
            raise ValueError("Unexpected release entry " + name)
        expected[name] = oid
    paths = list(site.rglob("*"))
    if any(p.is_symlink() for p in paths):
        raise ValueError("Unexpected symbolic link")
    actual = {p.relative_to(site).as_posix() for p in paths if p.is_file()}
    if actual != expected.keys():
        raise ValueError(f"File inventory differs: {sorted(actual ^ expected.keys())[:8]}")
    for name, oid in expected.items():
        raw = (site / name).read_bytes()
        if hashlib.sha1(f"blob {len(raw)}\0".encode() + raw).hexdigest() != oid:
            raise ValueError(f"Wrong Git blob: {name}")
    manifest = read(site / "data/digests.json")
    hashes = manifest["files"]
    if not hashes.keys() <= actual or any(digest(site / k) != v for k, v in hashes.items()):
        raise ValueError("Invalid published SHA-256 inventory")
    print(f"{revision[:7]}: {len(actual)} matching Git blobs, {len(hashes)} matching SHA-256 digests")


def recover_reports(html):
    """Replay only the 187 already public records, never infer missing fields or zeroes."""
    seed = json.loads(html.split(b'id="records">', 1)[1].split(b"</script>", 1)[0])
    pin = seed["sources"]["hcris"]["input"]
    if pin["sha256"] != HCRIS:
        raise ValueError("Wrong CMS vintage")
    reports = {}
    for ccn, group in seed["reports"].items():
        for row in group:
            key = row["id"]
            if not key or key in reports or row["ccn"] != ccn:
                raise ValueError("Invalid CMS report identity")
            reports[key] = {k: row[k] for k in ("ccn", *seed["fields"])}
    if len(reports) != 187:
        raise ValueError("Incomplete NY report set")
    return dict(input=pin, fields=seed["fields"], reports=reports)


def check_cms(raw, html):
    """Compare the pinned CMS download with all published NY rows and fields."""
    expected = recover_reports(html)
    if len(raw) != expected["input"]["bytes"] or hashlib.sha256(raw).hexdigest() != HCRIS:
        raise ValueError("Wrong CMS download")
    seed = json.loads(html.split(b'id="records">', 1)[1].split(b"</script>", 1)[0])
    rows = {}
    keys = {"ccn": "Provider CCN", "name": "Hospital Name",
            "start": "Fiscal Year Begin Date", "end": "Fiscal Year End Date"}
    for item in csv.DictReader(io.StringIO(raw.decode("utf-8-sig"), newline="")):
        if item["State Code"] != "NY":
            continue
        rid = item["rpt_rec_num"]
        if not rid or rid in rows:
            raise ValueError("Duplicate or missing CMS report ID")
        row = {k: item[v] for k, v in keys.items()}
        for key, title in expected["fields"].items():
            value = item[title].strip()
            row[key] = float(value) if value else None
        rows[rid] = row
    if rows.keys() != expected["reports"].keys():
        raise ValueError("CMS report IDs differ")
    for group in seed["reports"].values():
        for report in group:
            for key, value in rows[report["id"]].items():
                if value != report[key]:
                    raise ValueError(f"CMS mismatch {report['id']} {key}")
    blanks = sum(row[k] is None for row in rows.values() for k in expected["fields"])
    print(f"CMS FY2024 verified {len(rows)} NY reports, "
          f"{len(rows) * len(expected['fields'])} values, {blanks} missing")


def windows_bytes(text):
    return text.replace("\r\n", "\n").replace("\n", "\r\n").encode()


def rebuild_directory(site, source):
    """Repeat the archived static substitutions, using the prior release's public data."""
    web = source / "web"
    data = site / "data"
    hashes = read(data / "digests.json")["files"]
    (site / ".nojekyll").write_bytes(b"")
    (site / "hospitals").mkdir()
    for name in hashes:
        if name.startswith("data/") or name in ("index.html", "hospitals/index.html"):
            continue
        asset = web / name.replace("hospitals/home.", "hospital-home.")
        body = asset.read_text("utf8")
        if name == "hospital-visuals.js":
            groups = read(source / "config/hospital_payer_groups.json")
            body = body.replace('"__PAYER_GROUPS__"', json.dumps(groups))
        if name.endswith(".html"):
            for label, part in (("COMPARE", "compare/index"), ("PEER", "peers/index"),
                                ("SCORECARD", "compare/scorecard-index"), ("SYSTEM", "compare/systems-index")):
                body = body.replace(f"__{label}_DIGEST__", hashes[f"data/hospitals/{part}.json"])
        raw = asset.read_bytes() if name in ("hospital-peers.css", "hospitals/home.js") else windows_bytes(body)
        (site / name).write_bytes(raw)

    # Run only the landing module from the immutable archive in an isolated interpreter.
    subprocess.run([sys.executable, "-I", "-B", "-c", LANDING, str(source), str(site)], check=True)
    manifest = read(data / "manifest.json")
    parts = {k: hashes[k] for k in sorted(hashes, key=lambda s: s.split("/")) if k.startswith("data/")}
    census = {k: v for k, v in parts.items() if k != "data/manifest.json" and not k.startswith("data/hospitals/")}
    settings = dict(base="data/", base_path=manifest["base_path"], unsupported=manifest["unsupported_here"],
                    snapshot=hashlib.sha256(json.dumps(census, sort_keys=True).encode()).hexdigest(),
                    dataDigests=parts)
    head = '<script src="core.js"></script>'
    script = ('<script>window.CENSUS_EXPLORER_STATIC = ' + json.dumps(settings, separators=(",", ":"))
              + ';</script>\n<script src="static.js"></script>')
    index = (web / "index.html").read_text("utf8").replace(head, head + "\n" + script)
    (site / "index.html").write_bytes(windows_bytes(index))


LANDING = """
import json, sys
from pathlib import Path
src, site = map(Path, sys.argv[1:])
sys.path.insert(0, str(src / 'census_explorer'))
from hospital_landing import finder_list, map_preview
data = site / 'data/hospitals'
listing, count = finder_list(json.loads((data / 'registry.json').read_bytes())['sites'])
home = (src / 'web/hospital-home.html').read_text('utf8')
home = home.replace('__SITE_COUNT__', str(count)).replace('__SITE_LIST__', listing)
(site / 'hospitals/index.html').write_bytes(home.encode())
geo = json.loads((data / 'peers/locations.json').read_bytes())
(site / 'hospitals/map.svg').write_bytes(map_preview(geo).encode())
"""


def replay(tmp):
    site, source, engine, delta = (tmp / p for p in ("site", "source", "engine", "delta"))
    unpack(DIRECTORY, site, "data")
    unpack(ARCHIVE, source, "web", "config/hospital_payer_groups.json", "census_explorer/hospital_landing.py")
    rebuild_directory(site, source)
    verify_tree(site, DIRECTORY)

    unpack(GENERATOR, engine, "web", "census_explorer")
    (engine / "config").mkdir()
    costs = recover_reports(git("show", REPORTS + ":atlas.html"))
    (engine / "config/atlas_cost_reports.json").write_bytes(json.dumps(costs).encode())
    subprocess.run([sys.executable, "-I", "-B", "-c",
                    "import sys; from pathlib import Path; sys.path.insert(0, sys.argv[1]); "
                    "from census_explorer.atlas_pages import prepare; "
                    "prepare(Path(sys.argv[2]), None, Path(sys.argv[3]))",
                    str(engine), str(site), str(delta)], check=True)
    shutil.copytree(delta, site, dirs_exist_ok=True)
    unpack(APPS, site, "models", "intelligence")
    verify_tree(site, RELEASE)
    files = {p.relative_to(site).as_posix() for p in site.rglob("*") if p.is_file()}
    copied = {p for p in files if p.startswith(("intelligence/", "models/", "data/"))
              and p != "data/digests.json"}
    print(f"December release: {len(files - copied):,} regenerated, {len(copied):,} copied from pinned trees")
    return site


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, help="Keep the verified public snapshot in a NEW directory")
    cms = parser.add_mutually_exclusive_group()
    cms.add_argument("--check-cms", action="store_true", help="Download and verify CMS FY2024")
    cms.add_argument("--cms-file", type=Path, help="Verify a local CMS FY2024 CSV")
    args = parser.parse_args()
    out = args.out
    if args.check_cms or args.cms_file:
        html = git("show", REPORTS + ":atlas.html")
        if args.check_cms:
            from urllib.request import urlopen
            url = ("https://data.cms.gov/sites/default/files/2026-10/"
                   "46b1f5a0-a9dd-4431-beee-2ee7194b4135/CostReport_2024_Final.csv")
            with urlopen(url, timeout=45) as response:
                raw = response.read(4153390)
        else:
            raw = args.cms_file.read_bytes()
        check_cms(raw, html)
        if not out:
            return
    if out and (out.exists() or out.is_symlink()):
        parser.error("Choose a new destination")
    with TemporaryDirectory() as folder:
        site = replay(Path(folder))
        if out:
            shutil.copytree(site, out)


if __name__ == "__main__":
    main()
