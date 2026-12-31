"""Read-only, manual review of the exact December #9 and #10 pilot exports.

Requires the reviewed Git objects. Never fetches or executes proposed code.
This is historical evidence, not an acceptance gate for later model changes.
"""
from collections import Counter
import csv
from decimal import Decimal
import io
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from census_explorer.hospital_baseline import git

BASE = "3d0b4c8b6b0722ed8aba7159f932cd7d9d3d8f20"
LINKS = "1a65af6adbd652c5874e9b1744f1daca6a3d9e3c"
TIMING = "10df921457fbc76638d9ca3a67c07f72b577742f"


def rows(ref, name):
    content = git("show", f"{ref}:docs/platform/evidence/{name}.csv")
    return list(csv.DictReader(io.StringIO(content.decode("utf8"))))


def scope_check():
    links = rows(LINKS, "financial_links")
    template = git("show", LINKS + ":intelligence/links.js").decode()
    table, _ = json.JSONDecoder().raw_decode(template.split("const table=", 1)[1])
    sites = {r["pfi"]: r["certificate"] for r in rows(BASE, "outlook_directory")}
    if len(sites) != 218 or len(links) != 3270 or len({(r["pfi"], r["year"]) for r in links}) != len(links):
        raise ValueError("Unexpected directory or duplicate site-year")
    current = Counter(cert for pfi, cert in sites.items() if pfi not in table["full"])
    historical = Counter((r["certificate"], r["year"]) for r in links if r["status"] == "covered")
    mismatches = []
    for row in links:
        pfi, year, cert = row["pfi"], row["year"], row["certificate"]
        if sites[pfi] != cert or not 2010 <= int(year) <= 2024:
            raise ValueError((pfi, year, cert))
        blocked = int(year) in table["years"].get(pfi, [])
        if blocked != row["status"].startswith("withheld"):
            raise ValueError(f"JS and CSV disagree at {pfi} in {year}")
        if row["status"] != "covered":
            continue
        n = historical[cert, year]
        if n != int(row["covered_sites"]):
            raise ValueError("Wrong covered-site count")
        if n != current[cert]:
            mismatches.append((pfi, cert, n, current[cert]))
    print("Historical scope warning:", len(mismatches), "site-years,",
          len({m[0] for m in mismatches}), "sites,", len({m[1] for m in mismatches}), "certificates,",
          sum((n == 1) != (today == 1) for _, _, n, today in mismatches), "single/multiple changes")
    print("2024 classification:", dict(Counter(r["status"] for r in links if r["year"] == "2024")))


def project(row, label, pay, cost):
    end = int(row["end"][:4])
    ready = all(row[k] and int(row[k]) >= 0 for k in ("cash", "depreciation", "capex", "capitalPrincipal"))
    if ready:
        balance = Decimal(row["cash"])
    gap = Decimal(0)
    support = Decimal(0) if ready else None
    for year in range(end + 1, 2031):
        steps = year - (2025 if label.endswith("_bridge") else end)
        expense = Decimal(row["expense"]) * Decimal(cost) ** steps
        income = Decimal(row["net"]) * Decimal(pay) ** steps + Decimal(row["other"]) - expense
        if year >= 2026:
            if label == "withdrawal":
                # Remove only verified disclosures. Undisclosed support remains unidentified.
                income -= sum(Decimal(row[k]) for k in ("vap", "vapap") if row[k])
            gap += max(0, -income)
        if ready:
            balance += income + Decimal(row["depreciation"]) - Decimal(row["capex"]) - Decimal(row["capitalPrincipal"])
            if year >= 2026:
                # Maximum cumulative reserve deficit, with no intermediate injections.
                support = max(support, expense * 30 / 365 - balance)
    return income, gap, support


def check_exports():
    raw = [r for r in rows(BASE, "statewide_accounts") if r["year"] == "2024"]
    base = {r["code"]: r for r in raw}
    export = rows(TIMING, "five_year_comparison")
    if not (len(raw) == len(base) == len(export) == 164 and base.keys() == {r["code"] for r in export}):
        raise ValueError("Missing or duplicate filings")
    for label, pay, cost in (("flat", "1", "1"), ("pressure", "1.02", "1.04"), ("recovery", "1.04", "1.02"),
                             ("withdrawal", "1", "1"), ("pressure_bridge", "1.02", "1.04"),
                             ("recovery_bridge", "1.04", "1.02")):
        expected = []
        for result in export:
            row = base[result["code"]]
            values = project(row, label, pay, cost)
            expected.append(values)
            for suffix, amount in zip(("2030_operating", "5y_operating_gap", "5y_cash_injection"), values):
                observed = result[label + "_" + suffix]
                if amount is None:
                    if observed != "":
                        raise ValueError(f"Unexpected value for {row['code']} {label} {suffix}")
                elif not observed or abs(Decimal(observed) - amount) > Decimal("0.50001"):
                    raise ValueError(f"Mismatch for {row['code']} {label} {suffix}")
        cash = [v for _, _, v in expected if v is not None]
        print(label, "operating gap", round(sum(v for _, v, _ in expected)),
              "cash requirement", round(sum(cash)), "complete paths", len(cash))


if __name__ == "__main__":
    scope_check()
    check_exports()
