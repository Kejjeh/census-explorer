"""Offline assembly of the hospital workbench. Reporting units stay separate."""
import argparse
import csv
import hashlib
import json
import math
import statistics
from collections import Counter, defaultdict
from pathlib import Path

from .config import CONFIG_DIR

CMS_FIELDS = {
    "medicaid": "Net Revenue from Medicaid",
    "npr": "Net Patient Revenue",
    "dsh": "Disproportionate Share Adjustment",
    "ime": "Total IME Payment",
    "uncomp": "Cost of Uncompensated Care",
    "salary": "Total Salaries From Worksheet A",
    "fte": "FTE - Employees on Payroll",
    "residents": "Number of Interns and Residents (FTE)",
    "expense": "Less Total Operating Expense",
    "income": "Net Income",
    "cash": "Cash on Hand and in Banks",
    "current": "Total Current Assets",
    "due": "Total Current Liabilities",
}
EXTRACT = CONFIG_DIR / "atlas_cost_reports.json"
HCRIS_SHA = "bde32414133a7b4ae0bb092654f805ad9d20335764cb4f91feeb4ca129c4e782"


def as_number(value):
    if value is None or str(value).strip() in ("", "Not Available", "Not Applicable"):
        return None
    n = float(value)
    if not math.isfinite(n):
        raise ValueError("Invalid numeric field")
    return n


def unpack(part):
    if isinstance(part, list):
        return part
    for col, labels in part["dicts"].items():
        for row in part["rows"]:
            row[int(col)] = labels[row[int(col)]]
    return part["rows"]


def read(path):
    return json.loads(path.read_bytes())


def extract(source, pin):
    """Reproduce the public NY-only subset from the original pinned CMS file."""
    if pin["sha256"] != HCRIS_SHA or hashlib.sha256(source.read_bytes()).hexdigest() != HCRIS_SHA:
        raise ValueError("HCRIS input differs from approved snapshot")
    reports = {}
    with source.open(encoding="utf-8-sig", newline="") as fh:
        for r in csv.DictReader(fh):
            if r["State Code"] != "NY":
                continue
            key = r["rpt_rec_num"]
            if not key or key in reports:
                raise ValueError("Missing or duplicate CMS report identifier")
            reports[key] = dict(ccn=r["Provider CCN"], **{
                k: as_number(r[v]) for k, v in CMS_FIELDS.items()})
    if not reports:
        raise ValueError("Missing NY cost reports")
    return dict(input=pin, fields=CMS_FIELDS, reports=reports)


def cost_reports(raw, source, rows):
    if raw["input"]["sha256"] != source["sha256"] or raw["fields"] != CMS_FIELDS:
        raise ValueError("Wrong cost report vintage or columns")
    result = defaultdict(list)
    seen = set()
    for ccn, name, rid, start, end, *rest in rows:
        record = raw["reports"].get(rid)
        if not record or record["ccn"] != ccn or rid in seen or record["npr"] != as_number(rest[2]):
            raise ValueError("CMS cost report crosswalk mismatch")
        seen.add(rid)
        result[ccn].append(dict(record, name=name, id=rid, start=start, end=end))
    if seen != set(raw["reports"]):
        raise ValueError("Unmatched NY cost report")
    return result


def finance(rows):
    grouped = defaultdict(list)
    for cert, name, file, *fields, evidence in rows:
        if cert and evidence == "Verified filing":
            grouped[cert].append(dict(zip(("gross", "net", "expense", "result", "assets", "liabilities"),
                                          map(as_number, fields), strict=True), name=name, file=file))
    return {k: v[0] for k, v in grouped.items() if len(v) == 1}


def release_windows(archive):
    """Keep the last published revision, including suppressions, per exact measurement window."""
    result = {}
    for ccn, rows in archive.items():
        windows = {}
        for row in sorted(rows, key=lambda r: r[0]):
            date, start, end, value, denominator, lower, upper, note = row[:8]
            if not start or not end:
                continue
            windows[start, end] = [date, start, end, value if isinstance(value, (int, float)) else None,
                                   denominator, lower, upper, note]
        result[ccn] = [windows[k] for k in sorted(windows)]
    return result


def counties(data, geo):
    areas = read(data / "areas.json")
    ids = areas["geoids"]
    lookup = {v: i for i, v in enumerate(ids)}
    if len(ids) != len(lookup):
        raise ValueError("Duplicate census geography")
    measures = {}
    for k in ("total_population", "foreign_born_share", "bachelors_plus_share_all"):
        m = read(data / "values" / (k + ".json"))
        if m["release_id"] != areas["release_id"] or len(m["numeric"]["e"]) != len(ids):
            raise ValueError("Mixed census releases or geography lengths")
        measures[k] = m
    result = {}
    for f in geo["features"]:
        key = f["id"]
        if key not in lookup or key in result or len(key) != 5 or not key.startswith("36"):
            raise ValueError("Unmatched or duplicate county")
        i = lookup[key]
        values = {k: [m["numeric"]["e"][i], m["numeric"]["m"][i]] for k, m in measures.items()}
        result[key] = dict(values, name=f["properties"]["name"], shape=f["geometry"])
    if set(result) != {k for k in ids if k.startswith("36") and len(k) == 5}:
        raise ValueError("Missing NY counties")
    return result, measures["total_population"]["period_label"]


def extensions(registry, datasets, rows):
    """Public provider statistics and identifiers for optional, checksum-pinned tables."""
    anchors = defaultdict(list)
    for r in registry["sites"]:
        if r.get("map_status") == "mapped" and r.get("zip5") and r["zip5"].isdigit():
            anchors[r["zip5"][:3]].append((r["lat"], r["lon"]))
    positions = {k: [round(statistics.median(a), 5) for a in zip(*points)] for k, points in anchors.items()}
    timely = {}
    for r in rows("timely", "12/31/2025"):
        if r[3] in {"OP_18a", "OP_18b", "OP_18c", "OP_18d"} and r[8:] == ["01/01/2025", "12/31/2025"]:
            if r[5].isdigit() and r[6].isdigit() and int(r[6]) >= 11:
                bucket = timely.setdefault(r[0], {})
                if r[3] in bucket:
                    raise ValueError("Duplicate emergency department measure")
                bucket[r[3]] = [int(r[5]), int(r[6])]
    parts = {}
    for key in ("prices", "prices_southampton", "prices_eastern", "costs", "projects", "changes"):
        parts[key] = {period: {k: desc[k] for k in ("file", "sha256", "rows")}
                      for period, desc in datasets[key]["periods"].items()}
    return dict(anchors=positions, ed=timely, tables=parts,
                links={k: datasets[k]["url"] for k in [*parts, "timely"]})


def encode(obj):
    """JSON that is safe inside a script element."""
    return json.dumps(obj, ensure_ascii=True, separators=(",", ":"), allow_nan=False).replace("<", r"\u003c")


def state_record(registry):
    """Who runs each hospital and which main site it is listed under, as HFIS General publishes it.

    Keyed by fac_id. Only the published main-site link joins two sites, never a shared certificate.
    """
    hospitals = {s["fac_id"]: s for s in registry["sites"] if s["type_group"] == "hospital"}
    linked = {k: dict(hospitals=[], extensions=0) for k in hospitals}
    for s in registry["sites"]:
        main = s["main_site_fac_id"]
        if not main:
            continue
        if main not in hospitals or main == s["fac_id"]:
            raise ValueError("Unexpected HFIS main site for " + s["fac_id"])
        if s["type_group"] == "hospital":
            linked[main]["hospitals"].append(s["fac_id"])
        else:
            linked[main]["extensions"] += 1
    return dict(retrieval=registry["retrieval_manifest_id"],
                dates={k: registry["dates"][k] for k in ("nys", "nys_certification")},
                source=registry["sources"]["nys_certification"]["landing_page"],
                general=registry["sources"]["nys_general"]["landing_page"],
                sites={k: dict(type=s["type"], main=s["main_site_fac_id"], phone=s["phone"],
                               operators=[o["name"] for o in s["operators"]], cooperators=s["cooperators"],
                               **linked[k]) for k, s in hospitals.items()})


def page(web, encoded, hfis):
    """Put escaped records into the Atlas page. The reviewed filing links ship with the code."""
    html, css, js = [(web / ("atlas." + ext)).read_text("utf-8") for ext in ("html", "css", "js")]
    links = (web.parent / "intelligence/links.js").read_text("utf-8")
    js = "\n".join([links, *((web / name).read_text("utf-8") for name in
                             ("atlas-analysis.js", "atlas-markets.js", "atlas-exports.js")), js])
    return html.replace("__STYLE__", css).replace("__APP__", js).replace("__HFIS__", encode(hfis)).replace("__RECORDS__", encoded)


def build(data, registry, comparison, datasets, geo, web, costs=None):
    peer = data / "hospitals" / "peers"
    comp = peer.parent / "compare"

    def rows(key, year=None):
        parts = datasets[key]["periods"]
        return unpack(read(peer / parts[year or max(parts)]["file"]))

    # The original index is also serialized for the legacy scorecard.
    sites = {key: dict(value) for key, value in comparison["sites"].items()}
    groups = comparison["payer_groups"]
    mix = read(comp / comparison["mixes"]["sparcs"]["services"][0]["file"])
    for year, hospitals in mix.items():
        for pfi, (n, counts, omitted, reported) in hospitals.items():
            if len(groups) != len(counts) or len(groups) != len(reported) or omitted or sum(counts) != n:
                raise ValueError(f"SPARCS payer reconciliation failed {year} / {pfi}")
    system = read(comp / comparison["systems"]["file"])
    history = read(comp / system["site_history"]["file"])
    icr, excluded = {}, {}
    for year in datasets["finance"]["periods"]:
        raw = rows("finance", year)
        icr[year] = finance(raw)
        excluded[year] = len(raw) - len(icr[year])
    reports = cost_reports(costs or read(EXTRACT), datasets["hcris"]["input"], rows("hcris"))
    hybrid = next(m for m in comparison["archive"]["measures"] if m["id"] == "Hybrid_HWR")
    readmissions = release_windows(read(comp / hybrid["file"]))
    stars = {r[0]: r[2] for r in rows("cms_stars") if r[3] == "rated"}
    surveys = {r[0]: [as_number(r[7]), as_number(r[10]), as_number(r[11])]
               for r in rows("hcahps") if r[2] == "H_STAR_RATING"}
    los, diagnoses, infections = defaultdict(Counter), defaultdict(list), defaultdict(list)
    for pfi, _, length, count in rows("sparcs_los"):
        los[pfi][int(length.rstrip("+"))] += count
    for pfi, _, code, label, count in rows("sparcs_diagnosis"):
        diagnoses[pfi].append([code, label, count])
    for row in rows("infection"):
        if row[3] is not None and row[4] and row[13] == "Current HFIS match":
            infections[row[0]].append([row[i] for i in (2, 3, 9, 4, 8)])
    roster = {s["fac_id"]: s for s in registry["sites"]}
    for pfi, s in sites.items():
        source = roster[pfi]
        n = sum(los[pfi].values())
        median = None
        if n:
            cumulative = 0
            for days, count in sorted(los[pfi].items()):
                cumulative += count
                if cumulative * 2 >= n:
                    median = days
                    break
        s.update(ownership=source["ownership"], address=source["address1"], zip=source["zip5"],
                 opened=source.get("open_date"),
                 services=source["listed_services"], history=history.get(pfi, {}),
                 stay=[median, n], diagnoses=sorted(diagnoses[pfi], key=lambda r: -r[2])[:6],
                 infections=infections[pfi])
    shapes, period = counties(data, geo["counties"])
    metadata = {k: {field: datasets[k].get(field) for field in ("title", "scope", "notes", "url", "input")}
                for k in ("hcris", "sparcs", "sparcs_los", "sparcs_diagnosis", "infection",
                          "hcahps", "cms_stars", "finance")}
    payload = dict(sites=sites, groups=groups, mix=mix, icr=icr, excluded=excluded,
                   lab=extensions(registry, datasets, rows),
                   reports=reports, stars=stars, surveys=surveys, counties=shapes, period=period,
                   capacity=comparison["capacity"], dates=registry["dates"], sources=metadata,
                   release=registry["retrieval_manifest_id"], icrSources=system["annual_sources"],
                   sparcsSources=system["sparcs_sources"], sourceCount=datasets["sparcs"]["coverage"],
                   systemSources=system["sources"], fields=CMS_FIELDS, hybrid=readmissions,
                   archive=comparison["archive"]["catalog"])
    encoded = json.dumps(payload, ensure_ascii=True, separators=(",", ":"), allow_nan=False, sort_keys=True)
    return page(web, encoded.replace("<", r"\u003c"), state_record(registry))


def standalone(site, source):
    """Use a complete reviewed export without publishing or editing its inventory."""
    data = site / "data"
    p = data / "hospitals"
    hashes = read(data / "digests.json")["files"]
    for key, digest in hashes.items():
        if not (key.startswith(("data/hospitals/", "data/values/")) or key == "data/areas.json"):
            continue
        path = (site / key).resolve()
        if not path.is_relative_to(data.resolve()):
            raise ValueError(f"Invalid site file {key}")
        with path.open("rb") as fh:
            actual = hashlib.file_digest(fh, "sha256").hexdigest()
        if actual != digest:
            raise ValueError(f"Invalid site file {key}")
    datasets = read(p / "peers/index.json")["datasets"]
    costs = extract(source, datasets["hcris"]["input"]) if source else None
    return build(data, read(p / "registry.json"), read(p / "compare/index.json"), datasets,
                 read(p / "peers/locations.json"), CONFIG_DIR.parent / "web", costs)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", type=Path, help="Existing Atlas site root")
    parser.add_argument("--hcris", type=Path, help="Approved FY 2024 CMS cost report CSV")
    parser.add_argument("--out", type=Path, required=True, help="New standalone HTML or extract output")
    parser.add_argument("--extract", action="store_true", help="Reproduce the reviewed local NY cost extract")
    args = parser.parse_args()
    if args.extract:
        if not args.hcris:
            parser.error("--extract requires --hcris")
        raw = extract(args.hcris, read(CONFIG_DIR / "hospital_peer_pins.json")["hcris"])
        output = json.dumps(raw, separators=(",", ":"), sort_keys=True) + "\n"
    else:
        if not args.site or args.out.resolve().is_relative_to(args.site.resolve()):
            parser.error("Supply --site and an output outside the existing release")
        if not args.hcris and not EXTRACT.is_file():
            parser.error("Supply --hcris for the reviewed site export")
        output = standalone(args.site, args.hcris)
    with args.out.open("x", encoding="utf-8", newline="\n") as fh:
        fh.write(output)
