"""Pinned hospital-report relationships and CMS measures. Only 'fetch' uses the network."""
import argparse
import csv
import hashlib
import io
import json
import re
import zipfile
from collections import defaultdict
from pathlib import Path
from urllib.request import urlopen

from . import icr_history
from .hospitals import read_outputs, write_outputs


PINS = Path(__file__).resolve().parents[1] / "config" / "hospital_evidence.json"
MEASURES = {
    "visits.csv": {"Hybrid_HWR", *("READM_30_" + s for s in ("AMI", "CABG", "COPD", "HF", "HIP_KNEE", "PN"))},
    "mortality.csv": {"MORT_30_" + s for s in ("AMI", "CABG", "COPD", "HF", "PN", "STK")},
}


def verify(payload, pin):
    if len(payload) != pin["bytes"] or hashlib.sha256(payload).hexdigest() != pin["sha256"]:
        raise ValueError(f"Source bytes differ from the pinned release: {pin['url']}")


def source_rows(data):
    return csv.DictReader(io.TextIOWrapper(io.BytesIO(data), encoding="utf-8-sig", newline=""))


def cost_reports(blob):
    """Return only the cover certificate and the hospital row of Exhibit 1 (S-2 Part I)."""
    reports = {}
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        names = dict(csv.reader(io.TextIOWrapper(z.open("Hospital_Names.csv"), encoding="cp1252")))
        for path in z.namelist():
            match = re.fullmatch(r"2023_([0-9]{7})_ICR_Audited\.csv", path)
            if not match:
                continue
            stem = match[1]
            fields = {}
            with z.open(path) as stream:
                for row in csv.reader(io.TextIOWrapper(stream, encoding="cp1252", newline="")):
                    if row[:2] != [stem, "2023"] or len(row) != 6:
                        raise ValueError(f"Unexpected ICR record in {path}")
                    key = tuple(row[2:4])
                    if key in {("282", "11"), ("340", "300")}:
                        if key in fields:
                            raise ValueError(f"Duplicate ICR identification field in {path}")
                        fields[key] = row[5] if key == ("282", "11") else row[4]
            cert = fields.get(("282", "11"), "")
            ccn = fields.get(("340", "300"), "")
            if cert != stem + "H" or not re.fullmatch("[0-9]{6}", ccn) or cert in reports:
                raise ValueError(f"Ambiguous or missing certificate/provider in {path}")
            reports[cert] = {"ccn": ccn, "name": names[stem], "file": path}
    if not reports:
        raise ValueError("No audited hospital reports found")
    return reports


def enrollments(files):
    medicaid = defaultdict(list)
    for row in source_rows(files["medicaid.csv"]):
        medicaid[row["npi"]].append({"id": row["mmis_id"], "name": row["mmis_name"], "npi": row["npi"]})
    additional = defaultdict(set)
    for row in source_rows(files["additional_npis.csv"]):
        additional[row["ENROLLMENT ID"]].add(row["NPI"])
    by_ccn = defaultdict(list)
    seen = set()
    for row in source_rows(files["enrollments.csv"]):
        if row["ENROLLMENT STATE"] != "NY":
            continue
        eid, ccn, primary = (row[k] for k in ("ENROLLMENT ID", "CCN", "NPI"))
        others = sorted(additional[eid] - {primary})
        if eid in seen or not re.fullmatch("[A-Z0-9]{1,15}", ccn) or any(
            not re.fullmatch("[0-9]{10}", n) for n in [primary, *others]
        ):
            raise ValueError(f"Invalid NY hospital enrollment identifiers: {eid}")
        seen.add(eid)
        by_ccn[ccn].append({"id": eid, "name": row["ORGANIZATION NAME"], "npi": primary,
                            "additional": others, "multiple_flag": row["MULTIPLE NPI FLAG"],
                            "medicaid": [m for n in [primary, *others] for m in medicaid[n]]})
    return by_ccn


def quality(files):
    notes = {row["Footnote"]: row["Footnote Text"] for row in source_rows(files["footnotes.csv"])}
    by_ccn = defaultdict(list)
    keys = set()
    for filename, ids in MEASURES.items():
        for row in source_rows(files[filename]):
            measure = row["Measure ID"]
            if row["State"] != "NY" or measure not in ids:
                continue
            ccn = row["Facility ID"]
            key = (ccn, measure, row["Start Date"], row["End Date"])
            if key in keys:
                raise ValueError(f"Duplicate CMS observation: {key}")
            keys.add(key)
            note = row["Footnote"]
            by_ccn[ccn].append({
                "id": measure, "name": row["Measure Name"], "score": row["Score"],
                "denominator": row["Denominator"], "lower": row["Lower Estimate"],
                "upper": row["Higher Estimate"], "comparison": row["Compared to National"],
                "start": row["Start Date"], "end": row["End Date"],
                "note": (f"{note}: {notes[note]}" if note else ""),
            })
    return by_ccn


def build(cache, base, out, pins):
    if out.resolve() == base.resolve():
        raise ValueError("Choose a distinct output directory for the enriched registry")
    _, raw, cert = read_outputs(base)
    reg = json.loads(raw)
    if reg["data_mode"] != "live" or "hospital_evidence" in reg:
        raise ValueError("Expected the original live hospital registry")
    files = {}
    for name, pin in pins.items():
        files[name] = (cache / name).read_bytes()
        verify(files[name], pin)
    history = icr_history.build(cache / "icr-annual", json.loads(icr_history.PINS.read_text("utf-8")))
    reports = cost_reports(files["icr.zip"])
    baseline = {r["certificate"]: r["ccn"] for r in history["records"] if r["year"] == "2023" and not r["issues"]}
    if baseline != {c: r["ccn"] for c, r in reports.items()}:
        raise ValueError("2023 annual crosswalk disagrees with the enrollment linkage baseline")
    enrolled = enrollments(files)
    measures = quality(files)
    entities = {e["ccn"]: e for e in reg["cms_entities"]}
    conflicts = {r["fac_id"] for r in reg["reports"]["duplicates"]["field_conflicts"]
                 if r["field"] == "Operating Certificate Number"}
    covered = set()
    sites_by_cert = defaultdict(list)
    for s in reg["sites"]:
        certno = s["operating_certificate"]
        if s["type_group"] != "hospital" or s["fac_id"] in conflicts or certno not in reports:
            continue
        sites_by_cert[certno].append(s["fac_id"])
        ccn = reports[certno]["ccn"]
        if ccn in entities:
            covered.add(s["fac_id"])
    for ccn, e in entities.items():
        e["enrollments"] = enrolled.get(ccn, [])
        e["quality"] = measures.get(ccn, [])
    counts = {"reports": len(reports), "report_ccns": len({r["ccn"] for r in reports.values()}),
              "linked_hospital_sites": len(covered), "site_certificates": len(sites_by_cert),
              "cms_entities_with_enrollment": len(entities.keys() & enrolled.keys()),
              "cms_entities_with_quality_rows": len(entities.keys() & measures.keys()),
              "cms_entities_with_medicaid_ids": sum(any(en["medicaid"] for en in e["enrollments"])
                                                    for e in entities.values()),
              "quality_ccns_outside_registry": sorted(measures.keys() - entities.keys()),
              "enrollment_ccns_outside_registry": sorted(enrolled.keys() - entities.keys()),
              "report_certificates_without_hospital_site": sorted(reports.keys() - sites_by_cert.keys()),
              "report_ccns_outside_registry": sorted({r["ccn"] for r in reports.values()} - entities.keys())}
    reg["hospital_evidence"] = {"icr_year": 2023, "reports": reports, "sites_by_certificate": sites_by_cert,
                                "inputs": pins, "counts": counts, "history": history}
    write_outputs(out, reg, json.loads(cert))
    icr_history.standalone(cache / "NY-hospital-ICR-history.html", history)
    print(json.dumps(counts, indent=2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    for action in ("fetch", "build"):
        cmd = commands.add_parser(action)
        cmd.add_argument("--cache", type=Path, required=True)
        if action == "build":
            cmd.add_argument("--base", type=Path, required=True)
            cmd.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    pins = json.loads(PINS.read_text("utf-8"))
    if args.action == "build":
        build(args.cache, args.base, args.out, pins)
        return
    icr_history.fetch(args.cache / "icr-annual", json.loads(icr_history.PINS.read_text("utf-8")))
    args.cache.mkdir(parents=True, exist_ok=True)
    for filename, pin in pins.items():
        if filename == "medicaid.csv":
            # Health Data NY replaces this directory. Keep the small, dated projection.
            payload = PINS.with_name("hospital_medicaid_inpatient_20261207.csv").read_bytes().replace(b"\r\n", b"\n")
        else:
            with urlopen(pin["url"], timeout=120) as response:
                payload = response.read()
        verify(payload, pin)
        (args.cache / filename).write_bytes(payload)


if __name__ == "__main__":
    main()
