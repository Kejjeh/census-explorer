"""Explicit public source retrieval for a reviewed refresh candidate. No deployment."""
import argparse
import datetime as dt
import hashlib
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

HOST = "https://health.data.ny.gov"
CATALOG = {"general": "vn5v-hh5r", "certification": "2g9y-7kqm",
           "inpatient": "sf4k-39ay", "beds": "2dbc-sqe7"}
BASELINE = {"general": "2026-12-07", "certification": "2026-12-08",
            "inpatient": None, "beds": "2026-12-11"}


def validate_beds(rows, date):
    if not rows or len(rows) >= 5000:
        raise ValueError("Empty or possibly truncated bed report")
    counts = {}
    for row in rows:
        raw = row["facility_pfi"]
        if not raw.isascii() or not raw.isdigit() or row["as_of_date"][:10] != date:
            raise ValueError("Invalid PFI or dated observation")
        pfi = int(raw)
        if pfi in counts:
            raise ValueError("Duplicate PFI")
        n = row.get("total_staffed_acute_care")
        if n is not None and not str(n).isdigit():
            raise ValueError("Invalid bed count")
        counts[pfi] = int(n) if n is not None else None
    return dict(rows=len(counts), reporting=sum(n is not None for n in counts.values()),
                reported_beds=sum(n for n in counts.values() if n is not None))


def refresh(out):
    out.mkdir(parents=True, exist_ok=False)
    manifest = {"retrieved_utc": dt.datetime.now(dt.timezone.utc).isoformat(), "files": {}}

    def get(name, path):
        url = HOST + path
        with urlopen(url, timeout=90) as resp:
            raw = resp.read(8_000_000)
        if len(raw) == 8_000_000:
            raise ValueError("Unexpectedly large response")
        (out / name).write_bytes(raw)
        manifest["files"][name] = dict(url=url, bytes=len(raw), sha256=hashlib.sha256(raw).hexdigest())
        return json.loads(raw)

    summary = ["## New York Hospital Atlas refresh candidate", "",
               "Source | Latest NY update (UTC) | Baseline | Review",
               "---|---|---|---"]
    for key, code in CATALOG.items():
        meta = get(key + ".json", "/api/views/" + code + ".json")
        if meta["id"] != code:
            raise ValueError("Unexpected source metadata")
        day = dt.datetime.fromtimestamp(meta["rowsUpdatedAt"], dt.timezone.utc).date().isoformat()
        baseline = BASELINE[key]
        status = "Check revision" if not baseline or day > baseline else "No later date"
        summary.append(f"{key} | {day} | {baseline or '2024 discharges'} | {status}")
    route = "/resource/2dbc-sqe7.json?"
    latest = get("latest.json", route + urlencode({"$select": "max(as_of_date) as latest"}))
    day = dt.date.fromisoformat(latest[0]["latest"][:10]).isoformat()
    q = {"$select": "as_of_date,facility_pfi,facility_name,total_staffed_acute_care",
         "$where": f"as_of_date='{day}T00:00:00.000'", "$order": "facility_pfi,facility_name", "$limit": 5000}
    rows = get("capacity.json", route + urlencode(q))
    result = validate_beds(rows, day)
    manifest["capacity"] = dict(date=day, **result)
    summary += ["", f"Capacity for {day} covers {result['reporting']} reporting facilities of "
                f"{result['rows']} records and {result['reported_beds']:,} reported staffed acute beds.",
                "", "Check coverage, identifier changes and the reporting date before adopting this snapshot."]
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    (out / "report.md").write_text("\n".join(summary) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fetch", action="store_true", required=True)
    parser.add_argument("--out", type=Path, required=True)
    refresh(parser.parse_args().out)
