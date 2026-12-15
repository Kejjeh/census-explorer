"""Source-specific hospital records. Every table keeps its published unit of reporting."""
import csv
import io
import json
import re
import zipfile
from collections import defaultdict
from contextlib import ExitStack
from html.parser import HTMLParser

from .hospital_peers import number, pfi, rows


def project(pub, cache, key, title, scope, notes, columns, transform, url=None):
    groups = defaultdict(list)
    for r in rows(cache / key, encoding="cp1252" if key == "changes" else "utf-8-sig"):
        result = transform(r)
        if result is not None:
            period, values = result
            groups[period].append(values)
    pub.publish(key, title, scope, notes, columns, groups, url=url)


def fields(r, columns):
    return [r[k].strip() for k in columns]


def state_records(pub, cache):
    con = ["Facility Id", "Facility Name", "CON Project Number", "Project Status", "Total Project Cost",
           "Project Status Date", "Project Description", "Submission Type(s)"]
    project(pub, cache, "projects", "Projects and expansion", "NY facility ID (PFI)",
            "Hospital applications with a current HFIS hospital ID or an explicitly hospital facility type. Amount is proposed project cost. The public extract lists one project site.",
            con, lambda r: (r["Application Received Year"] or "Undated", fields(r, con)) if
            pfi(r["Facility Id"]) in pub.sites or r["Facility Type"].strip().lower() == "hospital" else None,
            "https://health.data.ny.gov/d/h343-jwie")
    cost = ["Facility Id", "Facility Name", "APR DRG Code", "APR DRG Description", "APR Severity of Illness Code",
            "APR Severity of Illness Description", "Discharges", "Median Cost", "Median Charge", "Mean Cost", "Mean Charge"]
    project(pub, cache, "costs", "Inpatient costs and case volume", "NY facility ID (PFI)",
            "All-payer SPARCS discharge groups. Restrict to the same APR-DRG and severity for hospital comparisons. Costs and charges are dollars per discharge.",
            cost, lambda r: (r["Year"], fields(r, cost)) if pfi(r["Facility Id"]) else None,
            "https://health.data.ny.gov/d/7dtz-qxmr")


def cms_records(pub, cache):
    enrollment = {en["id"]: e["ccn"] for e in pub.entities.values() for en in e.get("enrollments", [])}
    ip = ["Rndrng_Prvdr_CCN", "Rndrng_Prvdr_Org_Name", "DRG_Cd", "DRG_Desc", "Tot_Dschrgs",
          "Avg_Submtd_Cvrd_Chrg", "Avg_Tot_Pymt_Amt", "Avg_Mdcr_Pymt_Amt"]
    op = ["Rndrng_Prvdr_CCN", "Rndrng_Prvdr_Org_Name", "APC_Cd", "APC_Desc", "CAPC_Srvcs",
          "Avg_Tot_Sbmtd_Chrgs", "Avg_Mdcr_Alowd_Amt", "Avg_Mdcr_Pymt_Amt"]
    for key, title, cols, labels in [
        ("medicare_ip", "Medicare inpatient services", ip, ["DRG", "Service", "Discharges", "Average charge", "Average total payment", "Average Medicare payment"]),
        ("medicare_op", "Medicare outpatient services", op, ["APC", "Service", "Services", "Average charge", "Average allowed", "Average Medicare payment"])]:
        project(pub, cache, key, title, "Medicare CCN", "Original Medicare fee-for-service. Published service groups only. Compare the same service code; amounts are dollars.",
                ["CCN", "Reporting hospital", *labels], lambda r: ("2024", fields(r, cols)) if r["Rndrng_Prvdr_State_Abrvtn"] == "NY" else None)
    hc = ["Provider CCN", "Hospital Name", "rpt_rec_num", "Fiscal Year Begin Date", "Fiscal Year End Date",
          "Number of Beds", "Total Bed Days Available", "Net Patient Revenue", "Net Income", "Total Patient Revenue"]
    project(pub, cache, "hcris", "Medicare hospital cost reports", "Medicare CCN",
            "FY 2024 HCRIS public use file. Each row is one fiscal report; multiple reports can share a CCN. Revenue and income are dollars.",
            hc, lambda r: ("2024", fields(r, hc)) if r["Provider CCN"] in pub.entities or r.get("State Code", r.get("State", ""))=="NY" else None)
    for key, title, cols in [
        ("hcahps", "Patient experience · HCAHPS", ["HCAHPS Measure ID","HCAHPS Question","HCAHPS Answer Description","HCAHPS Answer Percent","HCAHPS Answer Percent Footnote","Patient Survey Star Rating","Patient Survey Star Rating Footnote","HCAHPS Linear Mean Value","Number of Completed Surveys","Survey Response Rate Percent"]),
        ("timely", "Timely care and emergency care", ["Condition","Measure ID","Measure Name","Score","Sample","Footnote"]),
        ("cms_hai", "CMS healthcare-associated infections", ["Measure ID","Measure Name","Score","Compared to National","Footnote"])]:
        cols = ["Facility ID", "Facility Name", *cols, "Start Date", "End Date"]
        project(pub, cache, key, title, "Medicare CCN", "Official CMS hospital-level observations. Each measure has its own unit, eligibility and dates. An unavailable CMS score stays unavailable.",
                cols, lambda r: (r["End Date"] or "Undated", fields(r, cols)) if r["State"]=="NY" else None)
    owners = ["ENROLLMENT ID","ORGANIZATION NAME","ROLE TEXT - OWNER","ASSOCIATION DATE - OWNER","PERCENTAGE OWNERSHIP"]
    project(pub, cache, "owners", "Medicare enrollment ownership", "Medicare enrollment ID",
            "Self-reported PECOS ownership or control interests on a matched hospital enrollment. The published association date and role describe each interest.",
            ["CCN", "Owner", "Enrollment ID","Enrolled organization","Role","Association date","Ownership %"],
            lambda r: ("November 2026", [enrollment[r["ENROLLMENT ID"]],r["ORGANIZATION NAME - OWNER"] or
                                         " ".join(filter(None,[r["FIRST NAME - OWNER"],r["LAST NAME - OWNER"]])), *fields(r, owners)])
            if r["ENROLLMENT ID"] in enrollment else None)
    chow = ["CCN - BUYER","ORGANIZATION NAME - BUYER","CCN - SELLER","ORGANIZATION NAME - SELLER","CHOW TYPE TEXT","EFFECTIVE DATE","ENROLLMENT ID - BUYER","ENROLLMENT ID - SELLER"]
    project(pub, cache, "changes", "Medicare ownership changes", "Buyer and seller Medicare enrollments",
            "Published transactions with a New York buyer or seller. Effective date and change type come from CMS.",
            chow, lambda r: ("September 2026 release", fields(r, chow)) if "NY" in (r["ENROLLMENT STATE - BUYER"],r["ENROLLMENT STATE - SELLER"]) else None)
    af = ["Facility Affiliations Certification Number","Facility Type Certification Number","facility_type","NPI","Provider Last Name","Provider First Name","Ind_PAC_ID"]
    project(pub, cache, "affiliations", "Clinician affiliations", "Individual NPI and Medicare facility CCN",
            "Exact facility or primary-hospital CCN in the NY CMS directory. Affiliation identifies a reported service relationship, not employment or a staffing headcount.",
            ["Facility CCN","Primary hospital CCN","Facility type","Clinician NPI","Last name","First name","PAC ID"], lambda r:
            ("2026 CMS release", fields(r, af)) if r[af[0]] in pub.entities or r[af[1]] in pub.entities else None)


class RateRows(HTMLParser):
    def __init__(self):
        super().__init__()
        self.records, self.cells, self.cell = [], [], None

    def handle_starttag(self, tag, attrs):
        if tag == "tr":
            self.cells = []
        elif tag in ("th", "td"):
            self.cell = []

    def handle_data(self, data):
        if self.cell is not None:
            self.cell.append(data)

    def handle_endtag(self, tag):
        if tag in ("th", "td") and self.cell is not None:
            self.cells.append(" ".join("".join(self.cell).split()))
            self.cell = None
        elif tag == "tr" and self.cells:
            self.records.append(self.cells)


def rate_records(pub, cache):
    parser = RateRows()
    parser.feed((cache / "medicaid_rates").read_text("utf-8"))
    rates = [r for r in parser.records if len(r)>=4 and re.fullmatch(r"[0-9]{7}", r[0])]
    if any(len(r)!=7 for r in rates):
        raise ValueError("Changed Medicaid outpatient rate table")
    pub.publish("medicaid_rates","NY Medicaid outpatient add-ons","Medicaid enrollment / published certificate stem",
                "Selected critical-access and sole-community hospital add-ons per visit, in dollars. The table preserves the published Medicaid billing ID and NPI.",
                ["Certificate stem","Medicaid ID","Billing NPI","Hospital","Clinic","Ambulatory surgery","Emergency department"],
                {"Apr 2024 – Mar 2025":rates})
    import pdfplumber
    schedules = {}
    with pdfplumber.open(cache / "inpatient_rates") as pdf:
        for page in pdf.pages:
            lines = page.extract_text().splitlines()
            exempt = any("Inpatient Exempt Unit" in x for x in lines[:4])
            key = "exempt_rates" if exempt else "inpatient_rates"
            tables = page.extract_tables()
            if len(tables) != 1:
                raise ValueError("Changed NY inpatient rate page structure")
            table = tables[0]
            if [" ".join(label.split()) for label in table[5][:2]] != ["Operating Certificate", "Hospital Name"]:
                raise ValueError("Unrecognized rate header")
            headers = ["Certificate stem","Hospital as filed", *[" ".join((c or "").split()) for c in table[3 if exempt else 2][2:]],"Source page"]
            headers = [label.replace("Psychiatri c Electro- convulsive", "Psychiatric Electroconvulsive") for label in headers]
            if len(set(headers)) != len(headers) or "" in headers:
                raise ValueError(f"Ambiguous rate labels on page {page.page_number}")
            cols, rates = schedules.setdefault(key, (headers, []))
            if cols != headers:
                raise ValueError("Inconsistent Medicaid rate definitions")
            page_rows = [r for r in table[6:] if re.fullmatch(r"[0-9]{7}",str(r[0]))]
            if len(page_rows) != sum(bool(re.match(r"^[0-9]{7}\s",s)) for s in lines):
                raise ValueError("Extracted rate rows do not reconcile to the printed page")
            rates.extend([*[" ".join((v or "").split()) for v in row],page.page_number] for row in page_rows)
    for key,(cols,rates) in schedules.items():
        pub.publish(key,"NY Medicaid " + ("exempt unit and hospital rates" if key == "exempt_rates" else "inpatient case rates"),
                    "Published certificate stem and named hospital",
                    "New York Medicaid fee-for-service schedule. Read each rate, percentage or factor in its own column. Several named locations may share a certificate stem. The published row and source page are retained.",
                    cols,{"April 1, 2026":rates},url=pub.sources["inpatient_rates"][1])
        pub.index[key]["input"] = pub.pins["inpatient_rates"]



def prices(pub, cache, key, landing):
    path = cache / key
    with ExitStack() as stack:
        if zipfile.is_zipfile(path):
            z = stack.enter_context(zipfile.ZipFile(path))
            member, = [n for n in z.namelist() if n.endswith(".csv")]
            raw = z.open(member)
        else:
            raw = path.open("rb")
        with io.TextIOWrapper(raw,encoding="utf-8-sig",newline="") as f:
            rd = csv.reader(f)
            meta = dict(zip(next(rd), next(rd)))
            cols = next(rd)
            npis = set(re.findall(r"\b\d{10}\b",meta["type_2_npi"]))
            ccns = sorted({e["ccn"] for e in pub.entities.values() for en in e.get("enrollments", [])
                           if npis.intersection([en["npi"], *en["additional"]])})
            if not ccns or meta["license_number|NY"] not in {s["operating_certificate"] for s in pub.sites.values()}:
                raise ValueError("Price-file organization cannot be corroborated")
            plans = [tuple(c.split("|")[1:3]) for c in cols if c.endswith("|negotiated_dollar")]
            groups = defaultdict(list)
            for row in rd:
                r = dict(zip(cols,row))
                for payer,plan in plans:
                    prefix = f"standard_charge|{payer}|{plan}|"
                    dollar, pct, formula = [r[prefix+k] for k in ("negotiated_dollar","negotiated_percentage","negotiated_algorithm")]
                    if dollar or pct or formula:
                        groups[meta["last_updated_on"] + " | " + payer + " | " + plan].append([meta["hospital_name"],payer,plan,r["code|1|type"],r["code|1"],r["description"],
                                     r["setting"],r["modifiers"],r["billing_class"],dollar,pct,formula,
                                     r["standard_charge|discounted_cash"],r["standard_charge|gross"]])
    pub.publish(key,"Negotiated prices · " + meta["hospital_name"].strip(),"Published hospital location and organization",
                f"Single reporting hospital: {meta['hospital_name']}, {meta['hospital_address']}. License {meta['license_number|NY']}; reported NPIs {', '.join(sorted(npis))}; matching CMS enrollment CCN {', '.join(ccns)}. Published charges exclude individual insurance benefits. Dollar, percentage and formula prices are separate.",
                ["Hospital","Payer","Plan","Code type","Billing code","Service","Setting","Modifiers","Billing class","Negotiated $","Negotiated %","Algorithm","Discounted cash $","Gross $"],
                groups,url=landing)


def spending(pub, cache):
    import duckdb
    npi_names = defaultdict(set)
    for entity in pub.entities.values():
        for en in entity.get("enrollments", []):
            for n in [en["npi"], *en["additional"]]:
                npi_names[n].add(en["name"])
    groups = defaultdict(list)
    with duckdb.connect() as con:
        con.execute("SET threads=3")
        con.execute("CREATE TEMP TABLE ids(npi VARCHAR PRIMARY KEY)")
        con.executemany("INSERT INTO ids VALUES (?)", [(n,) for n in npi_names])
        sql = """SELECT billing_provider_npi_num, substr(claim_from_month,1,4) yr, hcpcs_code,
                        sum(total_claim_lines),sum(cast(total_paid AS DECIMAL(30,2)))
                 FROM read_parquet(?) JOIN ids ON billing_provider_npi_num=npi
                 GROUP BY ALL ORDER BY yr,billing_provider_npi_num,hcpcs_code"""
        for n,yr,code,lines,paid in con.execute(sql,[str(cache / "spending")]).fetchall():
            groups[yr].append([n, " / ".join(sorted(npi_names[n])), code, lines, str(paid) if paid is not None else ""])
    pub.publish("spending","Medicaid outpatient and professional spending","Billing organization NPI",
                "National T-MSIS published HCPCS claim lines for billing NPIs on matched NY Medicare enrollments, aggregated by calendar year and code. The current enrollment defines the cohort. Geography of service and historical campus attribution are unknown. Suppressed claims are absent. Paid amounts exclude inpatient facility totals.",
                ["Billing NPI","Enrollment organization(s)","HCPCS","Published claim lines","Total paid ($)"],groups,
                url="https://opendata.hhs.gov/datasets/medicaid-provider-spending")


def discharge_tables(pub, cache):
    definitions = [
        ("sparcs", "All-payer inpatient discharges", ["payment_typology_1"], ["Primary payer"],
         "Count of inpatient discharges by published primary payer.", 50000),
        ("sparcs_los", "Length of stay", ["length_of_stay"], ["Length of stay (days)"],
         "Count of inpatient discharges for each published stay length. The state groups all stays of 120 days or more in 120+.", 200000),
        ("sparcs_diagnosis", "Discharges by diagnosis",
         ["ccsr_diagnosis_code", "ccsr_diagnosis_description"], ["CCSR diagnosis code", "Diagnosis group"],
         "Count of inpatient discharges in each published CCSR diagnosis category.", 200000),
    ]
    reference = None
    for key, title, fields_, labels, note, limit in definitions:
        source = json.loads((cache / key).read_bytes())
        if len(source) >= limit:
            raise ValueError(f"{key} aggregate query reached its result limit")
        totals, records = defaultdict(int), []
        for row in source:
            ident = pfi(row.get("permanent_facility_id"))
            count = int(row["discharges"])
            totals[ident] += count
            if ident:
                records.append([ident, row.get("facility_name",""), *[row.get(f,"") for f in fields_], count])
        if reference is not None and totals != reference:
            raise ValueError(f"{key} totals differ from the payer release for at least one facility")
        reference = totals
        pub.publish(key, title, "NY facility ID (PFI)", note + " Records with an unreleased facility ID cannot be assigned to a hospital.",
                    ["PFI","Facility",*labels,"Discharges"], {"2024":records},
                    url="https://health.data.ny.gov/d/sf4k-39ay",
                    extra={"source_discharges":sum(totals.values()), "unassigned_discharges":totals.get("",0)})


def linked_tables(pub, cache):
    discharge_tables(pub, cache)
    state_records(pub, cache)
    cms_records(pub, cache)
    rate_records(pub, cache)
    for key, landing in [("prices","https://www.stonybrookmedicine.edu/patient-information/finance"),
                         ("prices_southampton","https://southampton.stonybrookmedicine.edu/patients-visitors/financial-services/hospital-charges"),
                         ("prices_eastern","https://elih.stonybrookmedicine.edu/patients_visitors/patient_financial_services/understanding_your_hospital_charges")]:
        prices(pub, cache, key, landing)
    spending(pub, cache)
