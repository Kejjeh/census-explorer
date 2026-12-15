"""Audited NY hospital cost-report identification evidence, one row per filing."""
import csv
import hashlib
import io
import json
import re
import shutil
import zipfile
from collections import defaultdict
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
PINS = ROOT / "config" / "icr_history.json"
COVER = ("282", "11")
OLD_PROVIDER = ("690", "1")
PROVIDER = ("340", "300")
DESCRIPTIONS = {
    COVER: ("ICR - Cover Pages", "Operating Certificate #", "T"),
    OLD_PROVIDER: ("ICR - Exhibit 1", "Hospital identification data - provider number - Hospital -", "T"),
    PROVIDER: ("ICR - Exhibit 1", "Hosp & Hosp Hlth Care Complex ID Data - Provider number", "N"),
}


def csv_rows(archive, member):
    with archive.open(member) as stream:
        with io.TextIOWrapper(stream, encoding="cp1252", newline="") as text:
            yield from csv.reader(text)


def verify_dictionary(dictionary, provider):
    found = set()
    for path in dictionary.namelist():
        if path.lower().endswith(".csv"):
            for row in csv_rows(dictionary, path):
                field = tuple(row[:2])
                if field in (COVER, provider):
                    if tuple(cell.strip() for cell in row[2:5]) != DESCRIPTIONS[field]:
                        raise ValueError(f"Unexpected field definition {field} in {path}")
                    found.add(field)
    if found != {COVER, provider}:
        raise ValueError("Missing identification field in annual dictionary")


def annual_reports(year, archive, dictionary):
    provider = OLD_PROVIDER if year == "2010" else PROVIDER
    verify_dictionary(dictionary, provider)
    names = defaultdict(list)
    for stem, name in csv_rows(archive, "Hospital_Names.csv"):
        if name not in names[stem]:
            names[stem].append(name)
    rows, stems = [], set()
    for path in sorted(archive.namelist()):
        if not path.lower().endswith(".csv") or path == "Hospital_Names.csv" or re.fullmatch(
            rf"{year}_(Statewide_ICR_Audited|Data_Dictionary_Part[12])\.csv", path
        ):
            continue
        match = re.fullmatch(rf"{year}_([0-9]{{7}})_ICR_Audited\.csv", path)
        if not match or match[1] in stems:
            raise ValueError(f"Unrecognized or duplicate individual file: {path}")
        stem = match[1]
        stems.add(stem)
        values = defaultdict(list)
        for row in csv_rows(archive, path):
            field = tuple(row[2:4])
            if field in (COVER, OLD_PROVIDER, PROVIDER):
                if len(row) != 6 or row[:2] != [stem, year]:
                    raise ValueError(f"Wrong year, identifier or row shape in identity field of {path}")
                values[field].append(row[4 if field == PROVIDER else 5].strip())
        certs, ccns = values[COVER], values[provider]
        cert = certs[0] if len(certs) == 1 else ""
        ccn = ccns[0] if len(ccns) == 1 else ""
        issues = []
        if not re.fullmatch(r"[0-9]{7}[A-Z]", cert) or cert[:7] != stem:
            issues.append("Cover certificate disagrees with the file identifier or is unavailable.")
        if not re.fullmatch(r"[0-9]{6}", ccn):
            issues.append("Hospital provider number is missing, ambiguous or invalid.")
        other = OLD_PROVIDER if provider == PROVIDER else PROVIDER
        if values[other] and set(values[other]) != {ccn}:
            issues.append("Hospital provider fields disagree.")
        if not names.get(stem):
            issues.append("No hospital name in the annual index.")
        record = dict(year=year, file=path, names=names.get(stem, []), certificate=cert,
                      ccn=ccn, issues=issues)
        if issues:
            record["observed_fields"] = {"/".join(k): v for k, v in values.items() if v}
        rows.append(record)
    if not rows:
        raise ValueError(f"No individual hospital reports in {year}")
    return rows, {stem: names[stem] for stem in sorted(names.keys() - stems)}


def checked(path, pin):
    if path.stat().st_size != pin["bytes"]:
        raise ValueError(f"Pinned size mismatch: {path.name}")
    with path.open("rb") as stream:
        digest = hashlib.sha256()
        for part in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(part)
    if digest.hexdigest() != pin["sha256"]:
        raise ValueError(f"Pinned checksum mismatch: {path.name}")


def fetch(cache, pins):
    cache.mkdir(parents=True, exist_ok=True)
    for source in pins.values():
        for key in ("archive", "dictionary"):
            pin = source[key]
            path = cache / pin["file"]
            if path.exists():
                checked(path, pin)
                continue
            with NamedTemporaryFile(dir=cache, delete=False) as tmp:
                stage = Path(tmp.name)
            try:
                with urlopen(pin["url"], timeout=180) as remote, stage.open("wb") as out:
                    shutil.copyfileobj(remote, out)
                checked(stage, pin)
                stage.replace(path)
            finally:
                stage.unlink(missing_ok=True)


def build(cache, pins):
    records, sources = [], {}
    for year, source in sorted(pins.items()):
        paths = []
        for key in ("archive", "dictionary"):
            pin = source[key]
            path = cache / pin["file"]
            checked(path, pin)
            paths.append(path)
        with zipfile.ZipFile(paths[0]) as archive, zipfile.ZipFile(paths[1]) as dictionary:
            rows, index_only = annual_reports(year, archive, dictionary)
        records.extend(rows)
        sources[year] = {**source, "report_count": len(rows), "index_only": index_only,
                         "provider_field": "/".join(OLD_PROVIDER if year == "2010" else PROVIDER)}
    return {"sources": sources, "records": records}


def standalone(path, history):
    js = (ROOT / "web" / "hospitals.js").read_text("utf-8")
    data = json.dumps(history, separators=(",", ":")).replace("<", "\\u003c")
    path.write_text(f"""<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>New York audited hospital reports</title>
<style>body{{font:16px/1.5 system-ui;color:#152e39;max-width:78rem;margin:2rem auto;padding:0 1rem}}
a{{color:#005979}} select,input{{font:inherit;padding:.3rem}} table{{border-collapse:collapse;width:100%}}
th,td{{text-align:left;vertical-align:top;padding:.5rem;border-bottom:1px solid #cad3da}}
.table-scroll{{overflow:auto}} label{{display:inline-block;margin:0 1rem .7rem 0}}</style>
<main><h1>New York audited hospital reports</h1><section id="archive"></section></main>
<script type="application/json" id="records">{data}</script><script>{js}</script><script>
mountIcrArchive(document.querySelector('#archive'), JSON.parse(document.querySelector('#records').textContent),
new URLSearchParams(location.hash.slice(1)).get('q') || '');</script></html>""", "utf-8")
