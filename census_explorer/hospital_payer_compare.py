"""Exclusive payer components from reconciled, source-specific counts."""
from collections import defaultdict
import json
from .config import CONFIG_DIR


def mapping():
    groups = json.loads((CONFIG_DIR / "hospital_payer_groups.json").read_bytes())
    lookup = {label.strip().casefold(): i for i, labels in enumerate(groups.values()) for label in labels}
    if len(lookup) != sum(map(len, groups.values())):
        raise ValueError("Payer label assigned twice")
    return list(groups), lookup


def mixes(rows, audited, lookup):
    cells = defaultdict(list)
    for row in rows:
        service, label = row[2].rsplit(" · ", 1) if audited else ("All inpatient discharges", row[2])
        cells[service, row[0]].append((label, row))
    out = defaultdict(dict)
    for (service, ident), records in cells.items():
        counts = [0]*5
        reported = [False]*5 if audited else [True]*5
        omitted, seen, totals, problem = [], set(), set(), ""
        for label, row in records:
            normalized = label.strip().casefold()
            if normalized not in lookup:
                raise ValueError(f"Unreviewed payer label: {label!r}")
            if normalized in seen:
                problem = "Multiple published rows for one payer line"
            seen.add(normalized)
            if audited:
                totals.add(row[4])
                if row[13] != "Verified filing" or row[8] not in ("Source omitted payer cell","Published payer cell"):
                    problem = "Disputed filing or unreconciled service total"
                if row[5] is None and row[8]=="Source omitted payer cell":
                    omitted.append(label)
                    continue
            n = row[5] if audited else row[3]
            if not isinstance(n,(int,float)) or n<0 or not float(n).is_integer():
                problem = "Unverified component count"
            else:
                counts[lookup[normalized]]+=int(n)
                reported[lookup[normalized]]=True
        total = next(iter(totals)) if audited and len(totals)==1 else None if audited else sum(counts)
        if not total or total!=sum(counts):
            problem = problem or "Components do not reconcile to a positive published total"
        out[service][ident] = [None,problem] if problem else [int(total),counts,omitted,reported]
    return out
