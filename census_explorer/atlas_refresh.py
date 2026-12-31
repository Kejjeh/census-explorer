"""Explicit public source retrieval for a reviewed refresh candidate. No deployment."""
import argparse
from collections import Counter
import datetime as dt
import hashlib
import json
from pathlib import Path
import re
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
        # The state publishes whole counts as "652" or "652.0". Fractions and signs are errors.
        if n is not None and not re.fullmatch(r"[0-9]+(\.0+)?", str(n)):
            raise ValueError("Invalid bed count")
        counts[pfi] = int(str(n).split(".")[0]) if n is not None else None
    return dict(rows=len(counts), reporting=sum(n is not None for n in counts.values()),
                reported_beds=sum(n for n in counts.values() if n is not None))


# Published directory field -> state column. A site can have several rows, one per operator.
FIELDS = dict(name="facility_name", type="description", address1="address1", address2="address2", city="city",
              state="state", zip="fac_zip", phone="fac_phone", county_name_hfis="county",
              main_site_fac_id="main_site_facid", main_site_name="main_site_name",
              operating_certificate="opcert_num", open_date="fac_opn_dat")
POINT = ("latitude", "longitude")
GROUPS = dict(operators="operator_name", cooperators="cooperator_name", ownership_types="ownership_type")


def state_changes(sites, certification, general, certified):
    """Compare each published site with current state rows. Returns {fac_id: [[what, ours, theirs], ...]}."""
    def number(value):
        # The published file is a CSV and the live one is JSON, so 34 and 34.0 are the same count.
        try:
            return str(float(str(value).replace(",", "")))
        except (TypeError, ValueError):
            return value or ""

    def record(row, date, value):
        return " · ".join([row["attribute_type"], row["attribute_value"], number(value) or "no count",
                           row.get("sub_type") or "no status", date or "no date"])
    live, rows = {}, {}
    for row in general:
        live.setdefault(row["fac_id"], []).append(row)
    for row in certified:
        rows.setdefault(row["fac_id"], []).append(row)
    out = {}
    for site in sites:
        ident = site["fac_id"]
        if ident not in live:
            out[ident] = [["listed by the state", "yes", "no"]]
            continue
        diff = []
        for ours, theirs in FIELDS.items():
            now = sorted({row.get(theirs) or "" for row in live[ident]})
            if ours == "open_date":
                now = [day[:10] for day in now]
            if now != [site[ours] or ""]:
                diff.append([ours, site[ours] or "", " | ".join(now)])
        # The state blanks these for a while after it edits a record.
        had = "" if site["lat"] is None else f"{site['lat']}, {site['lon']}"
        now = sorted({", ".join(number(row[k]) for k in POINT) if all(row.get(k) for k in POINT) else ""
                      for row in live[ident]})
        if now != [had]:
            diff.append(["coordinates", had, " | ".join(now)])
        for ours, theirs in GROUPS.items():
            had = sorted({x["name"] if isinstance(x, dict) else x for x in site[ours]} - {""})
            now = sorted({row.get(theirs) or "" for row in live[ident]} - {""})
            if had != now:
                diff.append([ours, " | ".join(had), " | ".join(now)])
        had = Counter(record(x, x["effective_date"], x["measure_value_raw"]) for x in certification.get(ident, []))
        now = Counter(record(x, (x.get("effective_date") or "")[:10], x.get("measure_value"))
                      for x in rows.get(ident, []))
        diff += [["certificate record", x, ""] for x in sorted((had - now).elements())]
        diff += [["certificate record", "", x] for x in sorted((now - had).elements())]
        if diff:
            out[ident] = diff
    known, types = {s["fac_id"] for s in sites}, {s["type"] for s in sites}
    for ident, found in live.items():
        if ident not in known and found[0]["description"] in types:
            out[ident] = [["name", "", found[0]["facility_name"]], ["type", "", found[0]["description"]]]
    return out


def change_report(sites, changes):
    """Markdown for the reviewer. Changed and new hospitals in full, other sites counted."""
    published = {s["fac_id"] for s in sites}
    hospitals = {s["fac_id"]: s["name"] for s in sites if s["type_group"] == "hospital"}
    types = {s["type"] for s in sites if s["type_group"] == "hospital"}
    changed = [i for i in hospitals if i in changes]
    new = {i: rows[0][2] + ", new" for i, rows in changes.items() if i not in published and rows[1][2] in types}
    lines = ["", "## State records", "",
             f"{len(changed)} of {len(hospitals)} hospitals differ from the published copy. New hospitals: {len(new)}. "
             f"Other new or changed sites: {len(changes) - len(changed) - len(new)}.", ""]
    for ident, name in [(i, hospitals[i]) for i in changed] + sorted(new.items()):
        lines += [f"{name} ({ident})", ""]
        lines += [f"- {what}: {ours or 'none'} → {theirs or 'none'}" for what, ours, theirs in changes[ident]] + [""]
    return lines + ["Do not edit single records. A change needs a new reviewed retrieval of both files."]


def refresh(out, site=None):
    out.mkdir(parents=True, exist_ok=False)
    manifest = {"retrieved_utc": dt.datetime.now(dt.timezone.utc).isoformat(), "files": {}}

    def get(name, path, limit=8_000_000):
        url = HOST + path
        with urlopen(url, timeout=90) as resp:
            raw = resp.read(limit)
        if len(raw) == limit:
            raise ValueError("Unexpectedly large response")
        (out / name).write_bytes(raw)
        manifest["files"][name] = dict(url=url, bytes=len(raw), sha256=hashlib.sha256(raw).hexdigest())
        return json.loads(raw)

    summary = ["## Inside New York Hospitals refresh candidate", "",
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
    if site:
        def table(key, columns):
            route = "/resource/" + CATALOG[key] + ".json?"
            count = int(get(key + "-count.json", route + urlencode({"$select": "count(*) as n"}))[0]["n"])
            query = {"$select": ",".join(columns), "$order": ":id", "$limit": count + 1}
            rows = get(key + "-rows.json", route + urlencode(query), 64_000_000)
            if not count or len(rows) != count:
                raise ValueError(f"{key}: {len(rows)} rows, but the state counts {count}")
            return rows
        folder = site / "data/hospitals"
        sites = json.loads((folder / "registry.json").read_text("utf-8"))["sites"]
        ours = json.loads((folder / "certification.json").read_text("utf-8"))["sites"]
        changes = state_changes(
            sites, ours, table("general", ["fac_id", *FIELDS.values(), *POINT, *GROUPS.values()]),
            table("certification", ["fac_id", "attribute_type", "attribute_value", "measure_value",
                                    "sub_type", "effective_date"]))
        (out / "state_changes.json").write_text(json.dumps(changes, indent=1, ensure_ascii=False), encoding="utf-8")
        summary += change_report(sites, changes)
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    (out / "report.md").write_text("\n".join(summary) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fetch", action="store_true", required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--site", type=Path, help="staged site: also compare every published state record")
    args = parser.parse_args()
    refresh(args.out, args.site)
