"""Published hospital identities and measures in New York's 2024 HAI report."""

from itertools import chain
import re
import unicodedata


def alias_key(name):
    return re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFKD", name).casefold())


def report_directory(pdf):
    """Table 25 gives the reporting name, including units sharing a PFI."""
    aliases = {}
    county = None
    expected = ["County", "PFI", "CMS ID", "Hospital name", "Hospital name in the report"]
    for page in pdf.pages[96:100]:
        table = page.extract_table()
        if not table or table[0] != expected:
            raise ValueError(f"Unexpected HAI directory header on page {page.page_number}")
        previous = None
        for area, raw_id, ccn, hospital, short in table[1:]:
            if not raw_id:
                if not previous or not hospital or any((area, ccn, short)):
                    raise ValueError("Unrecognized report directory continuation")
                previous["name"] += " " + " ".join(hospital.split())
                continue
            county = " ".join(area.split()) if area else county
            key = alias_key(short)
            if key in aliases or not county or not re.fullmatch(r"\d{1,5}", raw_id):
                raise ValueError(f"Invalid or repeated HAI report alias: {short}")
            previous = {"pfi": str(int(raw_id)), "name": " ".join(hospital.split()), "alias": short,
                        "county": county, "ccn": ccn}
            aliases[key] = previous
    if len(aliases) != 159:
        raise ValueError("Changed 2024 hospital directory")
    return aliases


# Abbreviated labels printed in Table 12 and their unique corresponding Appendix 4 labels.
# Generic names such as "Univ Hosp" and "NYU Langone" can denote multiple campuses.
TABLE_12_LABELS = {
    "NYP-Brklyn": "NYP-Brklyn Methodist",
    "Univ Hosp SUNY": "Univ Hosp SUNY Upst",
    "South Brooklyn Healt": "South Brooklyn Health",
    "SUNY Downstate": "SUNY Downstate MedCr",
    "MidHudson Reg of": "MidHudson Reg of WMC",
    "UPMC Chautauqua": "UPMC Chautauqua WCA",
    "NYP-Lower": "NYP-Lower Manhattan",
    "UHS Chenango": "UHS Chenango Memor",
    "NYU Orth opedic": "NYU Orthopedic Hosp",
    "Sunnyview Rehab": "Sunnyview Rehab Hosp",
}


def report_rows(path, sites):
    import pdfplumber
    from .hospital_hai_2024_tables import hospital_table_rows
    from .hospital_hai_2024_labid import labid_rows

    records = []
    with pdfplumber.open(path) as pdf:
        directory = report_directory(pdf)
        table_aliases = {}
        for short, full in TABLE_12_LABELS.items():
            prefix, exact = alias_key(short), alias_key(full)
            if [k for k in directory if k.startswith(prefix)] != [exact]:
                raise ValueError(f"Changed or ambiguous report abbreviation: {short}")
            table_aliases[prefix] = directory[exact]
        for row in chain(hospital_table_rows(pdf), labid_rows(pdf)):
            key = alias_key(row["alias"])
            ident = directory.get(key)
            if not ident and 31 <= row["page"] <= 40:
                ident = table_aliases.get(key)
            if ident:
                facility = ident["pfi"]
                name = f"{ident['name']} ({ident['alias']})"
                county = ident["county"]
                site = sites.get(facility, {})
                status = "Current HFIS match" if site else "Historical ID only"
            else:
                facility, name, county, site = "", row["alias"], "", {}
                status = "Report name unresolved; excluded from peers"
            note = "; ".join(filter(None, [(row.get("note") or "").rstrip("."), f"NYSDOH 2024, p. {row['page']}"]))
            records.append([facility, name, row["measure"], row["value"],
                            row.get("denominator"), row.get("numerator"), row.get("lower"), row.get("upper"),
                            note, row["unit"], "", county, site.get("ownership", ""),
                            status, row.get("observed"), row.get("expected")])
    return records
