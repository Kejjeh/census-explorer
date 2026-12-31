"""Build certificate-level, signed NY funding disclosures from pinned ICR archives."""

import argparse
import csv
import json
import re
from collections import Counter
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

CONFIG = Path(__file__).resolve().parents[1] / "config"
YEARS = range(2010, 2025)
# The numeric addresses existed in earlier files with different meanings.
# Activate by dictionary vintage, never by the presence of a number alone.
PROGRAMS = {
    187: (2014, "DSRIP"), 190: (2014, "IAAF"), 193: (2014, "(VAP)"),
    196: (2016, "VAPAP"), 199: (2016, "VBP QIP"),
    208: (2017, "Critical Access Hospital"), 211: (2017, "Quality/Sole"),
    214: (2022, "Worker Bonus"),
}
ADJUSTMENTS = {
    230: "Indignt Care Pool Dist", 231: "Indigent Care",
    356: "OMH/OASAS", 357: "Professional Ed Pool Dist",
    358: "Profess Ed Pool Contribution", 361: "Trnsfr Rev",
    362: "Public Indigent Care Adj", 370: "State-directed Payment",
}
SUBTOTAL = (230, 231, *range(356, 365), 370)
NEEDED = {
    36: {*SUBTOTAL, 200, 249, 289, 290, 300, 366, 395},
    37: {90, *(i for n in PROGRAMS for i in range(n-2, n+1))},
    4930: {51},
}


def checked_archive(folder, pin):
    path = folder / pin["file"]
    if path.stat().st_size != pin["bytes"] or sha256(path.read_bytes()).hexdigest() != pin["sha256"]:
        raise ValueError(f"Source changed: {path.name}")
    return ZipFile(path)


def check_dictionary(archive, year):
    expected = {(36, n): text for n, text in ADJUSTMENTS.items() if n != 370 or year >= 2023}
    expected.update({(37, n): text for n, (first, text) in PROGRAMS.items() if year >= first})
    expected.update({(37, 90): "Gvrnmntl Grants", (4930, 51): "Reimbursement received from indigent care pool"})
    seen = set()
    for name in archive.namelist():
        if not name.lower().endswith(".csv"):
            continue
        for match in re.finditer(rb'^"(36|37|4930)","(\d+)",.*', archive.read(name), re.M):
            cell = group, line = int(match[1]), int(match[2])
            if cell not in expected:
                continue
            row = next(csv.reader([match[0].decode("cp1252")]))
            exhibit = {36: 46, 37: 27, 4930: 50}[group]
            if (cell in seen or row[2] != f"ICR - Exhibit {exhibit}" or expected[cell] not in row[3]
                    or row[4] != "N" or group == 37 and line in PROGRAMS and "Total" not in row[3]):
                raise ValueError(f"Changed definition at {year} {cell}")
            seen.add(cell)
    if expected.keys() != seen:
        raise ValueError(f"Missing dictionary cells for {year}: {expected.keys() - seen}")


def fields(raw, stem, year):
    out = {g: {} for g in NEEDED}
    prefix = f"{stem},{year},".encode()
    for match in re.finditer(rb"^\d{7},\d{4},(36|37|4930),(\d+),([^,\r\n]*),", raw, re.M):
        group, line, value = int(match[1]), int(match[2]), match[3]
        if line not in NEEDED[group]:
            continue
        if not match[0].startswith(prefix) or line in out[group] or not re.fullmatch(rb"-?\d+", value):
            raise ValueError(f"Invalid or duplicate funding cell at {stem} {year} {group}/{line}")
        out[group][line] = int(value)
    return out


def summarize(cells, year, net, gross):
    a, grants, aid = (cells[g] for g in (36, 37, 4930))
    # Zero only for reconstructing reconciled sparse subtotals. Preserve absent
    # disclosures as missing in every published amount.
    if (not {200, 249, 290, 300, 366} <= a.keys()
            or a[366] + sum(a.get(n, 0) for n in SUBTOTAL) != a[249]
            or a[249] + a.get(289, 0) + a.get(395, 0) != a[290]
            or a[200] - a[290] != a[300]):
        raise ValueError(f"Exhibit 46 does not reconcile for {year}")
    extra = {n: -a[n] for n in ADJUSTMENTS if n in a and n not in (230, 357)
             and (n != 370 or year >= 2023)}
    if a[300] != net or a[200] != gross:
        extra["scope"] = True
    if 90 in grants:
        extra[90] = grants[90]
    for n, (first, _) in PROGRAMS.items():
        # 2024 ICR instructions p. 34 retire IAAF from 2016 despite dictionary carryover.
        if year < first or n == 190 and year >= 2016:
            continue
        if grants.get(n, 0) != grants.get(n-2, 0) + grants.get(n-1, 0):
            raise ValueError(f"Exhibit 27 program split does not reconcile at {year} 37/{n}")
        if n in grants:
            extra[n] = grants[n]
    return [year, -a[230] if 230 in a else None, -a[357] if 357 in a else None,
            aid.get(51), extra]


def build(db, folder):
    reports = json.loads((CONFIG / "ny_icr_payers.json").read_bytes())
    dictionaries = json.loads((CONFIG / "ny_icr_dictionary.json").read_bytes())
    if set(reports) != set(map(str, YEARS)) or reports.keys() != dictionaries.keys():
        raise ValueError("Unexpected annual pin coverage")
    [(release,)] = db.execute("SELECT DISTINCT release_id FROM sites").fetchall()
    history, audit = {}, {}
    for year in YEARS:
        rows = db.execute("""SELECT certificate,report,net,gross FROM icr WHERE year=?
            AND certificate IN (SELECT certificate FROM sites) ORDER BY certificate""", [year]).fetchall()
        with checked_archive(folder, dictionaries[str(year)]) as dictionary:
            check_dictionary(dictionary, year)
        with checked_archive(folder, reports[str(year)]) as archive:
            names = archive.namelist()
            if not rows or len(set(names)) != len(names):
                raise ValueError(f"Missing cohort or duplicate source members in {year}")
            filings = [n for n in names if re.fullmatch(rf"{year}_\d{{7}}_ICR_Audited\.csv", n)]
            count = Counter(archive=len(filings), linked=len(rows), unlinked=len(filings)-len(rows))
            seen = set()
            for cert, name, net, gross in rows:
                if (not re.fullmatch(r"\d{7}[A-Z]", cert) or cert[:7] in seen
                        or name != f"{year}_{cert[:7]}_ICR_Audited.csv" or name not in filings):
                    raise ValueError(f"Unexpected certificate linkage at {year} {cert}")
                seen.add(cert[:7])
                cells = fields(archive.read(name), cert[:7], year)
                row = summarize(cells, year, net, gross)
                history.setdefault(cert, []).append(row)
                _, icp, education, receipt, extra = row
                count["scope"] += int(bool(extra.get("scope")))
                count["icp"] += int(icp is not None)
                count["education"] += int(education is not None)
                if icp is not None and receipt is not None:
                    count["agreement" if icp == receipt else "difference"] += 1
                for line in (*PROGRAMS, 90, 370):
                    count[str(line)] += int(line in extra)
            audit[year] = dict(count)
    return {"release": release, "version": 1, "history": history}, audit


def main():
    import duckdb
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("archives", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    with duckdb.connect(str(args.database), read_only=True) as db:
        payload, audit = build(db, args.archives)
    data = json.dumps(payload, separators=(",", ":"), allow_nan=False).encode()
    args.output.write_bytes(data)
    print(json.dumps({"sha256": sha256(data).hexdigest(), "bytes": len(data), "coverage": audit}))


if __name__ == "__main__":
    main()
