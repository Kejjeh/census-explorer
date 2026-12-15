"""Hospital-specific 2024 NY infection measures in Technical Report Tables 9 and 12."""
import re
from collections import Counter


SURGERIES = ("Colon surgery", "CABG chest", "Hip replacement or revision",
             "Abdominal hysterectomy", "Spinal fusion")
ICUS = ("Coronary ICU", "Cardiothoracic ICU", "Medical ICU", "Medical surgical ICU",
        "Surgical ICU", "Neurosurgical ICU", "Pediatric ICU", "Neonatal ICU")
WARDS = ("Medical wards", "Medical surgical wards", "Surgical wards", "Step down units",
         "Pediatric wards", "Oncology wards", "Mixed acuity wards", "Telemetry wards")
COMPARISONS = {"\u2b06": "Significantly higher than state average",
               "\u2b07": "Significantly lower than state average",
               "\u21d4": "No statistically significant difference from state average"}
COLORS = {0.863: COMPARISONS["\u21d4"], (1.0, 0.427, 0.451): COMPARISONS["\u2b06"],
          (0.522, 0.714, 1.0): COMPARISONS["\u2b07"]}


def _ssi(pdf):
    published = Counter()
    for n in range(20, 26):
        page = pdf.pages[n - 1]
        table = page.find_table()
        rows = table.extract()
        if rows[0][1::3][:5] != ["COLON SSI", "Chest SSI", "HPRO SSI", "HYST SSI", "FUSN SSI"]:
            raise ValueError(f"Unexpected SSI columns on report page {n}")
        for i, row in enumerate(rows[2:], 2):
            alias = row[0]
            if not alias or not any(row[2+3*k] for k in range(5)):
                continue
            # Two hospital names wrap onto an otherwise empty continuation line.
            if i+1 < len(rows) and rows[i+1][0] in ("WMC", "WCA"):
                alias += " " + rows[i+1][0]
            for k, surgery in enumerate(SURGERIES):
                j = 1 + 3*k
                count, procedures, printed = row[j:j+3]
                if not procedures:
                    continue
                denominator = int(procedures)
                if count == "NA":
                    if "NA" not in printed or denominator >= 20:
                        raise ValueError(f"Unexpected suppressed SSI rate: {alias}, {surgery}")
                    numerator = value = None
                    note = "Fewer than 20 procedures; New York withheld the rate and count."
                else:
                    nums = re.findall(r"\d+\.\d+", printed)
                    if len(nums) != 1 or denominator < 20:
                        raise ValueError(f"Unexpected SSI cell: {alias}, {surgery}")
                    numerator, value = int(count), float(nums[0])
                    x0, _, x1, _ = table.rows[i].cells[j+2]
                    y0 = table.rows[i].cells[0][1]
                    # The symbol font's bounding boxes lie a full row below the visible glyph.
                    # Its consistent 27.6-27.8 point offset holds for all five surgery columns.
                    marks = [c["text"] for c in page.chars if c["text"] in COMPARISONS
                             and x0 < c["x0"] < x1 and 27 < c["top"] - y0 < 28]
                    if len(marks) != 1:
                        raise ValueError(f"Ambiguous SSI flag: {alias}, {surgery}")
                    note = COMPARISONS[marks[0]]
                    published[k, marks[0]] += 1
                if row[16] and "\u2605" in row[16]:
                    note += ". Hospital reported no SSIs."
                yield dict(alias=alias, measure="Risk-adjusted surgical-site infections: " + surgery,
                           numerator=numerator, denominator=denominator, value=value,
                           note=note, unit="per 100 procedures", page=n)
    # Independent totals printed in the paragraph under Table 9 on page 25.
    for k, (n, high, low) in enumerate([(125,6,7),(35,1,2),(135,3,2),(95,2,1),(96,5,2)]):
        if (sum(published[k,m] for m in COMPARISONS), published[k,"\u2b06"], published[k,"\u2b07"]) != (n,high,low):
            raise ValueError(f"SSI flags do not reconcile for {SURGERIES[k]}")


def _comparison(page, bbox):
    x0,y0,x1,y1 = bbox
    x,y = (x0+x1)/2,(y0+y1)/2
    colors = {r["non_stroking_color"] for r in page.rects if r["x0"] < x < r["x1"] and r["top"] < y < r["bottom"]}
    if len(colors) != 1 or next(iter(colors)) not in COLORS:
        raise ValueError("Unrecognized background for a published CLABSI rate")
    return COLORS[colors.pop()]


def _clabsi(pdf):
    for n in range(31, 41):
        page = pdf.pages[n-1]
        table = page.find_table()
        rows = table.extract()
        icu = n < 36
        if rows[0][1] != ("Coronary ICU" if icu else "Medical Wards") or rows[4][0] != "State average rate":
            raise ValueError(f"Unexpected CLABSI columns on report page {n}")
        fields = [(1,2),(3,4),(5,6),(7,8),(9,10),(11,12),(13,14),(16,17)] if icu else [
            (1,2),(3,5),(6,7),(8,9),(10,11),(12,13),(14,15),(16,17)]
        for i,row in enumerate(rows[5:],5):
            for name,(j,k) in zip(ICUS if icu else WARDS,fields):
                pair,printed = row[j],row[k]
                if not pair and not printed:
                    continue
                nicu = name == "Neonatal ICU"
                if nicu:
                    level = row[15]
                    if level not in ("RPC","Lev 2/3","Lev 3"):
                        raise ValueError(f"Unexpected NICU level: {level}")
                    name += " (" + level + ")"
                if pair == printed == "NA":
                    value = numerator = denominator = None
                    note = "Rate and underlying counts unavailable in source."
                else:
                    m = re.fullmatch(r"(\d+|\*\*)/(\d+)", pair)
                    if not m or not re.fullmatch(r"(\* )?\d+\.\d",printed):
                        raise ValueError(f"Unrecognized CLABSI cell on report page {n}: {pair}, {printed}")
                    numerator = int(m[1]) if m[1].isdigit() else None
                    denominator,value = int(m[2]),float(printed.lstrip("* "))
                    if not nicu and numerator is not None and abs(1000*numerator/denominator-value) > .050001:
                        raise ValueError(f"CLABSI count and rate disagree for {row[0]}, {name}")
                    note = _comparison(page,table.rows[i].cells[k])
                    if printed.startswith("*"):
                        note += ". Rate marked * in source."
                    if numerator is None:
                        note += ". Infection count marked ** in source."
                if nicu:
                    note += (". No birth-weight adjustment for level II/III." if level == "Lev 2/3"
                             else ". Birth-weight-adjusted neonatal rate.")
                yield dict(alias=row[0],measure="Central line-associated bloodstream infections: " + name,
                           numerator=numerator,denominator=denominator,value=value,note=note,
                           unit="per 1,000 central line days",page=n)


def hospital_table_rows(pdf):
    """Yield only individual hospital rows; missing and withheld values remain unavailable."""
    yield from _ssi(pdf)
    yield from _clabsi(pdf)
