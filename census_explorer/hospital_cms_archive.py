"""Project CMS hospital archive releases to small NY-only, independently pinned slices.

Regenerate offline with python -m census_explorer.hospital_cms_archive ARCHIVE_DIR.
ARCHIVE_DIR holds catalog.json (the data array from CATALOG) and ISO-date.zip files.
"""
import csv
from datetime import datetime
import hashlib
import io
import json
from pathlib import Path
import re
import sys
from urllib.parse import urljoin
import zipfile

from .config import CONFIG_DIR

CATALOG = "https://data.cms.gov/provider-data/api/1/archive/aggregate/theme/hospitals/relative"
ROOT = CONFIG_DIR / "hospital_cms_archive"
MEMBER = re.compile(r"(?:632h-zaca_[0-9-]+_)?Unplanned[ _]Hospital[ _]Visits\s*-\s*Hospital\.csv|632h-zaca\.csv|pdc_s3_hos_data_632h_zaca\.csv", re.I)


def pack(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), sort_keys=True, allow_nan=False).encode("utf8")


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def date(value):
    if value.strip().lower() in ("", "not available", "n/a"): return None
    return datetime.strptime(value.strip(), "%m/%d/%Y").date().isoformat()


def metric_rows(raw):
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("cp1252")
    for row in csv.DictReader(io.StringIO(text)):
        code = row["Measure ID"].strip()
        if row["State"] != "NY" or not (code.startswith("READM_") or code == "Hybrid_HWR"):
            continue
        ident = (row.get("Facility ID") or row.get("Provider ID") or "").strip()
        if not re.fullmatch(r"[0-9A-Z]{6}", ident): raise ValueError("Invalid Medicare identifier")
        start = date(row.get("Start Date", row.get("Measure Start Date", "")))
        end = date(row.get("End Date", row.get("Measure End Date", "")))
        if start and end and end < start: raise ValueError("Inverted performance period")
        score = row["Score"].strip()
        try:
            score = float(score)
        except ValueError:
            pass  # Preserve the publisher's suppression or availability text.
        if isinstance(score,float) and not 0 <= score <= 100: raise ValueError("Invalid readmission rate")
        yield code, ident, [start, end, score, row["Denominator"], row["Lower Estimate"], row["Higher Estimate"],
                             row["Footnote"], row["Measure Name"], row.get("Facility Name") or row.get("Hospital Name")]


def project(folder):
    releases, measures = {}, {}
    for release in sorted(json.loads((folder/"catalog.json").read_bytes()), key=lambda r:r["date"]):
        if release["type"] != "theme": continue
        day = release["date"]
        path = folder / (day + ".zip")
        url = urljoin("https://data.cms.gov",release["url"])
        if not url.startswith("https://data.cms.gov/provider-data/") or day in releases: raise ValueError("Invalid release")
        raw = path.read_bytes()
        meta = dict(url=url, sha256=sha(raw), size=len(raw), rows=0)
        releases[day] = meta
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            candidates = [n for n in z.namelist() if "__MACOSX/" not in n and MEMBER.fullmatch(n.split("/")[-1])]
            if not candidates: continue
            if len(candidates)!=1: raise ValueError("Ambiguous archive member")
            meta["member"] = candidates[0]
            data = z.read(candidates[0])
            meta["member_sha256"] = sha(data)
        seen = set()
        for code, ident, obs in metric_rows(data):
            key = (code, ident, *obs[:2])
            if key in seen: raise ValueError(f"Duplicate observation in {day}: {key}")
            seen.add(key)
            measures.setdefault(code, {}).setdefault(ident, []).append([day, *obs])
        meta["rows"] = len(seen)
        if not seen: raise ValueError("No NY readmissions in identified file")
    ROOT.mkdir(exist_ok=True)
    options = []
    for code, records in sorted(measures.items()):
        payload = pack(records)
        name = f"archive-{code}.json"
        (ROOT/name).write_bytes(payload)
        last = max((obs for rows in records.values() for obs in rows), key=lambda r:r[0])
        options.append(dict(id=code, label=last[8]+" ("+code+")", file=name, sha256=sha(payload)))
    (ROOT/"index.json").write_bytes(pack(dict(catalog=CATALOG,releases=releases,measures=options)))


def publish(emit):
    catalog = json.loads((ROOT/"index.json").read_bytes())
    for item in catalog["measures"]:
        raw = (ROOT/item["file"]).read_bytes()
        if sha(raw) != item["sha256"]: raise ValueError("CMS archive digest mismatch")
        emit(item["file"],raw)
        compact = {}
        for ccn, observations in json.loads(raw).items():
            for r in sorted(observations,key=lambda row:row[0]):
                if not (r[1] and r[2]): continue
                period=" through ".join(datetime.fromisoformat(d).strftime("%m/%d/%Y") for d in r[1:3])
                compact.setdefault(period,{})[ccn]=[r[0],r[3],r[4],r[5],r[6]]
        payload=pack(compact);name="windows-"+item["id"]+".json"
        emit(name,payload);item["windows"]={"file":name,"sha256":sha(payload)}
    return catalog


if __name__ == "__main__":
    project(Path(sys.argv[1]))
