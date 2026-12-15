"""Build offline, source-scoped hospital comparison tables from pinned public releases."""
import argparse
import csv
from collections import Counter, defaultdict
import hashlib
import json
import math
from pathlib import Path
import re
import tempfile
import zipfile

from . import icr_history
from .hospital_peer_fetch import CONFIG, PINS, digest

ROOT = CONFIG.parents[1]
PEER_FIELDS = ["Identifier", "Reported hospital", "Measure", "Value", "Denominator", "Numerator",
               "Lower limit", "Upper limit", "Published comparison / note", "Unit", "Version",
               "County", "HFIS ownership", "Record status", "Observed", "Expected"]


def rows(path, encoding="utf-8-sig"):
    with path.open(encoding=encoding, newline="") as source:
        yield from csv.DictReader(source)


def number(s):
    try:
        n = float(s)
        return n if math.isfinite(n) else None
    except (TypeError, ValueError):
        return None


def pfi(s):
    s = str(s or "").strip()
    return str(int(s)) if s.isascii() and s.isdecimal() and int(s) > 0 else ""


def encoded(obj):
    return json.dumps(obj, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()


def pack(records, columns):
    """Dictionary-code repetitive text in large slices, retaining raw typed cells."""
    if len(records) < 3000:
        return records
    lookup = {}
    for i in range(len(columns)):
        distinct = set()
        for r in records:
            if not isinstance(r[i], str):
                break
            distinct.add(r[i])
            if len(distinct) > min(4000, len(records)//8):
                break
        else:
            if sum(map(len, distinct)) / max(1, len(distinct)) >= 4:
                lookup[i] = {v: n for n, v in enumerate(sorted(distinct))}
    if not lookup:
        return records
    packed = [[lookup[i][v] if i in lookup else v for i,v in enumerate(row)] for row in records]
    return {"dicts": {str(i): list(d) for i,d in lookup.items()}, "rows": packed}


class Publisher:
    def __init__(self, out, registry, pins, sources):
        self.out, self.reg, self.pins, self.sources = out, registry, pins, sources
        self.index = {}
        self.sites = {pfi(s["fac_id"]): s for s in registry["sites"] if s["type_group"] == "hospital"}
        self.entities = {e["ccn"]: e for e in registry["cms_entities"]}

    def publish(self, key, title, scope, notes, columns, groups, kind="records", url=None, extra=None):
        parts = {}
        for i, (period, records) in enumerate(sorted(groups.items())):
            if not records:
                continue
            payload = encoded(pack(records, columns))
            checksum = hashlib.sha256(payload).hexdigest()
            path = self.out / f"{key}-{i}-{checksum[:12]}.json"
            path.write_bytes(payload)
            parts[str(period)] = {"file": path.name, "rows": len(records),
                                  "sha256": checksum}
        if not parts:
            raise ValueError(f"No data found for {title}")
        self.index[key] = dict(title=title, scope=scope, notes=notes, columns=columns, periods=parts,
                               kind=kind, url=url or self.sources[key][1], input=self.pins.get(key),
                               coverage=extra or {})


def peer_row(r, measure, value, denom="", num="", low="", high="", note="", unit="", version="",
             observed="", expected=""):
    return [pfi(r["Facility ID"]), r.get("Hospital Name", r.get("Facility Name", "")),
            measure, value, denom, num, low, high, note, unit, version,
            r.get("Hospital County", ""), "", "", observed, expected]


def state_tables(pub, cache):
    definitions = [
        ("safety", "Patient safety", "Year", "Risk-adjusted events per 1,000 eligible discharges. Compare within one AHRQ software version. Intervals are the published 95% limits. NS means the difference from the reference was not statistically significant."),
        ("safety_composite", "Patient safety composite (PSI 90)", "Year", "New York's published composite score for selected patient safety indicators, with 95% limits. Measures are grouped by software version. The state file has no 2016 period."),
        ("safety_volume", "Patient safety event counts", "Year", "Published PSI event counts, with no eligible-case denominator in this file. Volume alone is not a risk-adjusted quality ranking."),
        ("infection", "Hospital-acquired infections", "Year", "NYSDOH indicators use different units and eligible populations. Choose one indicator and unit. Read the published comparison before interpreting a difference."),
        ("maternity", "Maternity practices", "Year", "Percent of the published eligible delivery group. The denominator column names that group."),
        ("cardiac", "Cardiac outcomes", "Year of Hospital Discharge", "Risk-adjusted mortality percentage by procedure. Single years and pooled periods are separate."),
        ("readmissions", "All-payer preventable readmissions", "Discharge Year", "SPARCS potentially preventable readmission chains per 100 at-risk admissions. The CMS measure has a different population and definition."),
    ]
    for key, title, year, note in definitions:
        groups, excluded = defaultdict(list), Counter()
        for r in rows(cache / key):
            if key == "safety":
                v = peer_row(r, r["PSI Code"] + " · " + r["PSI Value"], r["Risk Adjusted Rate"], r["Total Cases"],
                             r["Numerator"], r["Lower 95CI RAR"], r["Upper 95CI RAR"],
                             "State: " + (r["Compare to State"] or "unavailable") + " / US: " +
                             (r["Compare to National"] or "unavailable"), "per 1,000 eligible discharges",
                             r["Software Version"], r["Observed Rate"], r["Expected Rate"])
            elif key == "safety_composite":
                v = peer_row(r, r["PSI Code"] + " - " + r["PSI Value"], r["Composite Measure"],
                             low=r["Lower 95CI"], high=r["Upper 95CI"], note=r["Compare to State"],
                             unit="composite score", version=r["Software Version"])
            elif key == "safety_volume":
                v = peer_row(r, r["PSI Code"]+" · "+r["PSI Value"], r["Volume"], unit="reported events", version=r["Software Version"])
            elif key == "infection":
                v = peer_row(r, r["Indicator Name"], r["Indicator Value"], r["Denominator"], r["Infections Observed"],
                             r["Indicator Lower Confidence Limit"], r["Indicator Upper Confidence Limit"],
                             r["Comparison Results"], r["Indicator Units"], expected=r["Infections Predicted"])
            elif key == "maternity":
                v = peer_row(r, r["Measure Name"] + " · " + r["Denominator"], r["Percent"], r["Denominator"],
                             r["Count"], unit="%")
            elif key == "cardiac":
                v = peer_row(r, r["Procedure"], r["Risk-Adjusted Mortality Rate"], r["Number of Cases"],
                             r["Number of Deaths"], r["Lower Limit of Confidence Interval"], r["Upper Limit of Confidence Interval"],
                             r["Comparison Results"], "%", observed=r["Observed Mortality Rate"], expected=r["Expected Mortality Rate"])
            else:
                v = peer_row(r, "Potentially preventable readmissions", r["Risk Adjusted PPR Rate"],
                             r["At Risk Admissions "], r["Observed PPR Chains"], unit="per 100 at-risk admissions",
                             version=r["Software Version"], observed=r["Observed PPR Rate"], expected=r["Expected PPR Rate"])
            if not v[0]:
                excluded[r[year]] += 1
                continue
            site = pub.sites.get(v[0], {})
            v[11] = (v[11] or site.get("county_name", "")).title()
            v[12] = site.get("ownership", "")
            v[13] = "Current HFIS match" if site else "Historical ID only"
            groups[r[year]].append(v)
        if key == "infection":
            from .hospital_hai_report import report_rows
            if "2024" in groups:
                raise ValueError("Reconcile the report with the 2024 open-data release before combining them")
            groups["2024"] = report_rows(cache / "hai_2024", pub.sites)
        pub.publish(key, title, "NY facility ID (PFI)", note, PEER_FIELDS, groups, "peer",
                    "https://health.data.ny.gov/d/" + pub.sources[key][0],
                    {"aggregate_or_missing_id_rows": excluded})
        if key == "infection":
            part = pub.index[key]["periods"]["2024"]
            pub.index[key]["coverage"]["2024_rows_without_verified_pfi"] = sum(not r[0] for r in groups["2024"])
            part.update(url=pub.sources["hai_2024"][1], input=pub.pins["hai_2024"],
                        note="2024 uses the technical report. Hospital names and PFIs come from Appendix 4. Open the source for plotted intervals and graphical comparison symbols. The 2007 pilot encrypted hospital identifiers.")
            pub.index[key]["coverage"]["anonymous_2007_pilot"] = pub.pins["hai_2007"]


FINANCE = {("285", "1"): "Total patient service revenue", ("285", "5"): "Net patients service revenue",
           ("285", "6"): "Total operating expenses", ("285", "7"): "Net income from service to patients",
           ("10", "100"): "Total assets", ("10", "177"): "Total liabilities"}


def payer_fields(dictionary):
    fields, bases = {}, {}
    found_finance = set()
    for name in dictionary.namelist():
        if name.lower().endswith(".csv"):
            for r in icr_history.csv_rows(dictionary, name):
                key = tuple(r[:2])
                if key in FINANCE:
                    if FINANCE[key].lower() not in r[3].lower() or r[4] != "N":
                        raise ValueError(f"Unexpected financial dictionary field: {r}")
                    found_finance.add(key)
                if r[2].strip().lower() != "icr - exhibit 32" or int(r[1]) >= 300:
                    continue
                # A few published charity descriptions contain an unescaped comma.
                # The trailing type/source/start/end fields have fixed positions.
                if len(r) > 8 and r[-4:-2] == ["N", "ICR"]:
                    desc = ",".join(r[3:-4]).replace(chr(34), "").strip()
                    r = [*r[:3], desc, *r[-4:]]
                if r[4] != "N":
                    raise ValueError(f"Unexpected Exhibit 32 dictionary field: {r[:5]}")
                label = re.split(r"\s+-\s+", r[3].strip().rstrip("-").strip())[-1].strip()
                if (r[0], r[1]) in fields or not label:
                    raise ValueError(f"Ambiguous payer field: {r}")
                fields[r[0], r[1]] = label
                if r[1] == "11":
                    basis = re.split(r"\s+-\s+",r[3].strip().rstrip("-").strip())
                    if len(basis) < 3 or basis[-1].lower() != "total":
                        raise ValueError(f"Unrecognized Exhibit 32 total: {r}")
                    bases[r[0]] = " · ".join(" ".join(b.split()) for b in basis[1:-1])
    if any(fields.get((k, "11"), "").lower() != "total" for k in ("4318", "4320")):
        raise ValueError("Missing acute totals in Exhibit 32")
    if found_finance != FINANCE.keys():
        raise ValueError("Missing financial dictionary field")
    # The 2010 dictionary also has legacy discharge classes without a reported line-11 total.
    return {k: v for k, v in fields.items() if k[0] in bases}, bases


def reconciled_counts(total, components):
    """An omitted payer receives no share even if the filed counts reconcile."""
    return (total is not None and total > 0
            and all(n is not None and n >= 0 and n.is_integer() for n in components)
            and sum(components) == total)


def payer_mix(pub, cache):
    periods, finance, audit = defaultdict(list), defaultdict(list), Counter()
    hist = pub.reg["hospital_evidence"]["history"]
    for year, src in hist["sources"].items():
        paths = [cache.parent / "icr-annual" / src[k]["file"] for k in ("archive", "dictionary")]
        for path, key in zip(paths, ("archive", "dictionary")):
            icr_history.checked(path, src[key])
        with zipfile.ZipFile(paths[1]) as dz, zipfile.ZipFile(paths[0]) as z:
            fields, bases = payer_fields(dz)
            for rec in (r for r in hist["records"] if r["year"] == year):
                values = {}
                for r in icr_history.csv_rows(z, rec["file"]):
                    field = tuple(r[2:4])
                    if field in fields or field in FINANCE:
                        if field in values or r[:2] != [rec["file"].split("_")[1], year] or len(r) != 6:
                            raise ValueError(f"Invalid payer record {rec['file']} {field}")
                        values[field] = r[4]
                finance[year].append([rec["certificate"], " / ".join(rec["names"]), rec["file"],
                                      *[values.get(k, "") for k in FINANCE],
                                      "Disputed certificate" if rec["issues"] else "Verified filing"])
                for cls, basis in bases.items():
                    if not any(cl == cls for cl, _ in values):
                        continue
                    total = number(values.get((cls, "11")))
                    observed = [(ln, number(val)) for (cl, ln), val in values.items() if cl == cls and ln != "11"]
                    reconciled = reconciled_counts(total, [n for _, n in observed])
                    if not reconciled:
                        audit["unavailable_or_unreconciled_filer_denominators"] += 1
                    for (cl, ln), label in fields.items():
                        if cl != cls or ln == "11":
                            continue
                        count = number(values.get((cl, ln)))
                        # An omitted cell is kept unavailable even when the other rows sum to the total.
                        pct = 100 * count / total if reconciled and count is not None else None
                        status = "Source omitted payer cell" if count is None else "Published payer cell"
                        if not reconciled:
                            status += " · denominator missing, zero or unreconciled"
                        periods[year].append([rec["certificate"], " / ".join(rec["names"]), basis + " · " + label,
                                              pct, total, count, "", "", status, "%", "", "", "",
                                              "Disputed filing" if rec["issues"] else "Verified filing", "", ""])
    pub.publish("finance", "Audited hospital finances", "NY ICR filing certificate",
                "Annual reported dollars. Assets and liabilities are General Fund amounts (Exhibit 23); revenue and expenses are from Exhibit 26A. Blank means unreported.",
                ["Certificate", "Filer", "Report", *FINANCE.values(), "Evidence"], finance,
                url="https://www.health.ny.gov/facilities/hospital/rate_setting/centers/index.htm")
    pub.publish("payer", "Audited payer mix", "NY ICR filing certificate",
                "Exhibit 32. Shares use each service’s own reported days or discharges. A service with no filed cells is absent. Managed care and fee-for-service lines remain separate. Blank payer cells stay unavailable. A certificate may cover multiple campuses.",
                PEER_FIELDS, periods, "peer", "https://www.health.ny.gov/facilities/hospital/rate_setting/centers/index.htm", dict(audit))


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("cache", type=Path)
    ap.add_argument("registry", type=Path)
    args = ap.parse_args()
    cache, reg_dir = args.cache, args.registry
    sources = json.loads(CONFIG.read_text("utf-8"))
    pins = json.loads(PINS.read_text("utf-8"))
    for k, (_, url) in sources.items():
        if pins[k]["url"] != url or digest(cache / k) != pins[k]["sha256"]:
            raise ValueError(f"Unexpected source bytes or URL for {k}")
    from .hospital_peer_records import linked_tables
    registry = reg_dir / "registry.json"
    out = reg_dir / "peers"
    out.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=reg_dir) as tmp:
        stage = Path(tmp)
        pub = Publisher(stage, json.loads(registry.read_bytes()), pins, sources)
        state_tables(pub, cache)
        payer_mix(pub, cache)
        linked_tables(pub, cache)
        manifest = {"registry_sha256": digest(registry), "datasets": pub.index}
        for path in stage.iterdir():
            path.replace(out / path.name)
        index = stage / "index.json"
        index.write_bytes(encoded(manifest))
        index.replace(out / "index.json")
    for k, ds in pub.index.items():
        print(k, sum(p["rows"] for p in ds["periods"].values()), len(ds["periods"]))


if __name__ == "__main__":
    main()
