"""Build an offline research database from the reviewed December hospital release.

Input digests are validated before use. The database and Parquet files are local
analysis artifacts, never a Pages deployment or a public disclosure clearance.
"""
import argparse
import csv
import hashlib
import json
import re
import tempfile
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

from .atlas import unpack

VERSION = "1.5.2"
RELEASE = "hospitals-20261212T234725+0000"
PINS = {
    "registry.json": "d323ff8bf2341eadd8f58b7b06dcac32497472457ef0669ce65bcfbfd2b34e2d",
    "compare/index.json": "00c25aafbf78da0cbc829aaad9bb3b3aa23e4eecde53818c6c63f8cb6f38f075",
    "peers/index.json": "c35bee5c75f86f3f95586ef8a707f1721600a9e950a729c25ede8f9711c174bc",
}
GROUPS = ["Commercial", "Other government", "Medicaid", "Medicare", "Other"]
SCHEMAS = {
    "sites": """pfi VARCHAR PRIMARY KEY, name VARCHAR, county VARCHAR, fips VARCHAR,
        certificate VARCHAR, ccn VARCHAR, city VARCHAR, zip5 VARCHAR, site_type VARCHAR,
        system_name VARCHAR, latitude DOUBLE, longitude DOUBLE, opened DATE, release_id VARCHAR""",
    "icr": """certificate VARCHAR, year SMALLINT, filer VARCHAR, report VARCHAR,
        gross DECIMAL(24,4), net DECIMAL(24,4), expense DECIMAL(24,4), result DECIMAL(24,4),
        assets DECIMAL(24,4), liabilities DECIMAL(24,4), margin DOUBLE, source_id VARCHAR,
        PRIMARY KEY (certificate, year)""",
    "sparcs": """pfi VARCHAR, year SMALLINT, payer VARCHAR, discharges BIGINT,
        status VARCHAR, source_id VARCHAR, PRIMARY KEY (pfi,year,payer),
        CHECK (discharges IS NULL OR discharges=0 OR discharges>=11)""",
    "coverage": """year SMALLINT PRIMARY KEY, statewide BIGINT, unassigned BIGINT,
        released_pfi BIGINT, reportable_linked BIGINT, other_or_withheld BIGINT,
        released_sites INTEGER, linked_sites INTEGER, reportable_sites INTEGER, source_id VARCHAR""",
    "icr_service": """certificate VARCHAR, year SMALLINT, service VARCHAR, unit VARCHAR,
        payer VARCHAR, numerator BIGINT, denominator BIGINT, share DOUBLE, status VARCHAR,
        source_id VARCHAR, PRIMARY KEY(certificate,year,service,payer),
        CHECK (numerator IS NULL OR numerator=0 OR numerator>=11)""",
    "clinical": """year SMALLINT, pfi VARCHAR, family VARCHAR, code VARCHAR, label VARCHAR,
        severity VARCHAR, discharges BIGINT CHECK(discharges>=11), mean_cost DECIMAL(24,4),
        mean_charge DECIMAL(24,4), directory_linked BOOLEAN, source_id VARCHAR,
        PRIMARY KEY(year,pfi,family,code,severity)""",
    "staffed": """pfi VARCHAR, observed DATE, staffed_acute INTEGER, source_id VARCHAR,
        PRIMARY KEY(pfi,observed)""",
    "certified": """pfi VARCHAR, snapshot_date DATE, category VARCHAR, certification VARCHAR,
        certified_beds INTEGER, effective_date DATE, source_id VARCHAR,
        PRIMARY KEY(pfi,snapshot_date,category,certification)""",
    "cms_fy24": """report_id VARCHAR PRIMARY KEY, ccn VARCHAR, facility VARCHAR, fiscal_start DATE,
        fiscal_end DATE, beds INTEGER, available_bed_days BIGINT, npr DECIMAL(24,4),
        income DECIMAL(24,4), gross DECIMAL(24,4), source_id VARCHAR""",
    "exclusions": """source_id VARCHAR, reason VARCHAR, row_count BIGINT, PRIMARY KEY(source_id,reason)""",
    "sources": """source_id VARCHAR PRIMARY KEY, release_id VARCHAR, relative_path VARCHAR,
        artifact_sha256 VARCHAR, source_url VARCHAR, input_sha256 VARCHAR,
        retrieved_utc VARCHAR, expected_rows INTEGER, description VARCHAR""",
}


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def duck():
    try:
        import duckdb
    except ImportError as exc:
        raise RuntimeError("Use the optional analytics environment with duckdb==" + VERSION) from exc
    if duckdb.__version__ != VERSION:
        raise RuntimeError("Use duckdb==" + VERSION + " for this release")
    return duckdb


def digest(path):
    with path.open("rb") as fh:
        return hashlib.file_digest(fh, "sha256").hexdigest()


def numeric(value):
    if value is None or str(value).strip() in ("", "Not Available", "Not Applicable"):
        return None
    parsed = Decimal(str(value))
    require(parsed.is_finite() and parsed.as_tuple().exponent >= -4, "Unexpected amount precision")
    return parsed


def checked_integer(value):
    n = numeric(value)
    require(n is not None and n >= 0 and n == int(n), "Invalid count")
    return int(n)


def suppress(values):
    """Also mask a complement if the entire suppressed remainder would be 1–10."""
    hidden = {i for i, n in enumerate(values) if n is not None and 0 < n < 11}
    if hidden and sum(values[j] for j in hidden) < 11:
        choices = [(n, i) for i, n in enumerate(values) if n is not None and n >= 11]
        if choices:
            hidden.add(min(choices)[1])
    return hidden


def verified_finance(rows, year, excluded):
    counts = Counter(r[0] for r in rows if r[-1] == "Verified filing" and r[0])
    for cert, name, report, *values, status in rows:
        if not cert or status != "Verified filing" or counts[cert] != 1:
            excluded["not a unique verified filing"] += 1
            continue
        gross, net, expense, result, assets, liabilities = map(numeric, values)
        if None not in (net, expense, result):
            require(abs(net - expense - result) <= 1, f"ICR arithmetic {cert} {year}")
        margin = float(result / net) if net and net > 0 and result is not None else None
        yield cert, year, name, report, gross, net, expense, result, assets, liabilities, margin


def services(rows, year, verified, excluded):
    groups = defaultdict(list)
    for row in rows:
        if row[13] != "Verified filing" or row[0] not in verified:
            excluded["unverified service filing"] += 1
            continue
        label, sep, payer = row[2].rpartition(" · ")
        require(sep and payer, "Unexpected Exhibit 32 label")
        groups[row[0], label].append((payer, row[3], row[4], row[5]))
    for (cert, service), cells in groups.items():
        unit = "discharges" if "discharge" in service.lower() else "days"
        require(unit == "discharges" or "day" in service.lower(), "Unrecognized service unit")
        denominators = {d for _, _, d, _ in cells}
        require(len(denominators) == 1, "Inconsistent service total")
        denominator = denominators.pop()
        valid = (denominator is not None and denominator >= 11
                 and sum(val or 0 for _, _, _, val in cells) == denominator
                 and all(val is None or (0 <= val <= denominator and share is not None)
                         for _, share, _, val in cells))
        hidden = suppress([c[3] for c in cells])
        for j, (payer, share, _, n) in enumerate(cells):
            if n is None:
                flag = "unreported"
            elif not valid:
                flag = "unreconciled_or_small_total"
            elif j in hidden:
                flag = "withheld"
            else:
                require(abs(100*n/denominator - share) < .00001, "Invalid service share")
                flag = "reported"
            yield (cert, year, service, unit, payer,
                   checked_integer(n) if flag == "reported" else None,
                   checked_integer(denominator) if valid else None,
                   n/denominator if flag == "reported" else None, flag)


def clinical_rows(rows, family, year, linked, excluded):
    """Exclude all ambiguous keys before masking within each PFI and code family."""
    groups = defaultdict(list)
    keys = Counter()
    for row in rows:
        key = row[0], row[2], row[4] if family == "APR-DRG" else ""
        keys[key] += 1
        groups[row[0]].append((key, row))
    for pfi, cells in groups.items():
        col = {"APR-DRG": 6, "CCSR": 4, "LOS": 3}[family]
        counts = [checked_integer(row[col]) for _, row in cells]
        hidden = suppress(counts)
        for j, ((_, code, severity), row) in enumerate(cells):
            if not pfi or not code or keys[pfi, code, severity] != 1:
                excluded["missing or duplicate clinical key"] += 1
                continue
            if j in hidden or counts[j] < 11:
                excluded["withheld clinical cell"] += 1
                continue
            cost, charge = (numeric(row[9]), numeric(row[10])) if family == "APR-DRG" else (None, None)
            yield (year, pfi, family, code, row[3] if family != "LOS" else code,
                   severity, counts[j], cost, charge, pfi in linked)


class Release:
    def __init__(self, site):
        self.site = site
        self.files = json.loads((site/"data/digests.json").read_bytes())["files"]
        self.sources = {}
        self.excluded = defaultdict(Counter)
        self.registry = self.read("registry", "registry.json", PINS["registry.json"])
        require(self.registry["retrieval_manifest_id"] == RELEASE, "Unexpected release")
        self.comp = self.read("directory", "compare/index.json", PINS["compare/index.json"])
        self.ds = self.read("datasets", "peers/index.json", PINS["peers/index.json"])["datasets"]
        require(self.comp["payer_groups"] == GROUPS, "Payer grouping changed")

    def read(self, key, file, pin, url=None, input_hash=None, when=None, n=None, description=None):
        path = "data/hospitals/" + file
        require(key not in self.sources and self.files.get(path) == pin, "Digest index mismatch for " + file)
        raw = (self.site/path).read_bytes()
        require(hashlib.sha256(raw).hexdigest() == pin, "Artifact hash mismatch for " + file)
        self.sources[key] = (key, RELEASE, path, pin, url, input_hash, when, n, description)
        return json.loads(raw)

    def peer(self, key, year):
        meta = self.ds[key]
        p = meta["periods"][year]
        origin = meta.get("input") or {}
        url = p.get("url") or meta.get("url")
        if key in ("finance", "payer"):
            url = self.comp["mixes"]["payer"]["sources"][year]
        if p.get("input_sha256") and p["input_sha256"] != origin.get("sha256"):
            origin = {}
        source_id = key + "/" + year
        rows = unpack(self.read(source_id, "peers/"+p["file"], p["sha256"], url,
                                p.get("input_sha256") or origin.get("sha256"),
                                origin.get("retrieved_utc"), p["rows"], meta["notes"]))
        require(len(rows) == p["rows"] and all(len(r) == len(meta["columns"]) for r in rows),
                "Unexpected peer schema or row count for " + source_id)
        return rows, source_id

    def directory(self, write):
        sites = self.comp["sites"]
        registry = {s["fac_id"]: s for s in self.registry["sites"]}
        require(len(registry) == len(self.registry["sites"]), "Duplicate registry PFI")
        cap = self.comp["capacity"]
        require(sum(s["beds"] is not None for s in sites.values()) == cap["matched_sites"],
                "Staffed hospital count mismatch")
        self.sources["capacity"] = ("capacity", RELEASE, "data/hospitals/compare/index.json",
                                    PINS["compare/index.json"], cap["url"], cap["sha256"],
                                    None, cap["rows"], "Staffed acute beds. Missing sites stay null.")
        for pfi, s in sites.items():
            record = registry[pfi]
            require(record["operating_certificate"] == s["certificate"] and
                    record["county_fips"] == s["fips"] and re.fullmatch("36[0-9]{3}", s["fips"]),
                    "Directory identity mismatch for " + pfi)
            lat, lon = s["point"] or (None, None)
            write("sites", (pfi, s["name"], s["county"], s["fips"], s["certificate"],
                            s.get("ccn"), s["city"], record["zip5"], s["type"], s["system"],
                            lat, lon, record["open_date"] or None, RELEASE))
            write("staffed", (pfi, cap["date"], s["beds"], "capacity"))

        for date in self.ds["beds"]["periods"]:
            rows, source = self.peer("beds", date)
            for pfi, _, category, kind, count, effective in rows:
                write("certified", (pfi, date, category, kind, count, effective or None, source))

    def finances(self, write):
        for year in self.ds["finance"]["periods"]:
            rows, source = self.peer("finance", year)
            verified = set()
            for obs in verified_finance(rows, year, self.excluded[source]):
                verified.add(obs[0])
                write("icr", obs+(source,))
            rows, source = self.peer("payer", year)
            for obs in services(rows, year, verified, self.excluded[source]):
                write("icr_service", obs+(source,))
        rows, source = self.peer("hcris", "2024")
        for ccn, name, rid, start, end, beds, days, npr, income, gross in rows:
            dates = [datetime.strptime(s, "%m/%d/%Y").date() for s in (start, end)]
            require(dates[0] <= dates[1], "CMS date order")
            write("cms_fy24", (rid, ccn, name, *dates, numeric(beds), numeric(days),
                               numeric(npr), numeric(income), numeric(gross), source))

    def sparcs(self, write):
        service = self.comp["mixes"]["sparcs"]["services"][0]
        mix = self.read("mix", "compare/" + service["file"], service["sha256"])
        require(set(mix) == set(self.ds["sparcs"]["periods"]), "SPARCS year mismatch")
        for year, records in mix.items():
            audit = self.ds["sparcs"]["periods"][year]["audit"]
            rows, source = self.peer("sparcs", year)
            released = Counter()
            for pfi, _, _, n in rows:
                released[pfi] += checked_integer(n)
            total = audit["source_discharges"]
            require(sum(released.values())+audit["unassigned_discharges"] == total, "Statewide mismatch")
            if year == "2024":
                self.clinical_totals = released
            require(set(records) == set(released).intersection(self.comp["sites"]), "PFI coverage mismatch")
            linked = sites = 0
            for pfi, (n, counts, _, flags) in records.items():
                require(len(counts) == len(flags) == len(GROUPS) and
                        sum(map(checked_integer, counts)) == n == released[pfi], "PFI total mismatch")
                if n < 11:
                    self.excluded[source]["withheld site total"] += 1
                    continue
                sites += 1
                linked += n
                write("sparcs", (pfi, year, "All", n, "reported", source))
                hidden = suppress(counts)
                for j, payer in enumerate(GROUPS):
                    status = "unreported" if not flags[j] else ("withheld" if j in hidden else "reported")
                    value = counts[j] if status == "reported" else None
                    write("sparcs", (pfi, year, payer, value, status, source))
            write("coverage", (year, total, audit["unassigned_discharges"], sum(released.values()),
                               linked, sum(released.values())-linked, len(released), len(records), sites, source))

    def clinical(self, write):
        for key, family in [("sparcs_diagnosis", "CCSR"), ("sparcs_los", "LOS"), ("costs", "APR-DRG")]:
            for year in self.ds[key]["periods"]:
                rows, source = self.peer(key, year)
                if family in ("CCSR", "LOS"):
                    counts = Counter()
                    for row in rows:
                        counts[row[0]] += checked_integer(row[-1])
                    require(year == "2024" and counts == self.clinical_totals,
                            "Clinical site counts differ from SPARCS discharges")
                for obs in clinical_rows(rows, family, year, self.comp["sites"], self.excluded[source]):
                    write("clinical", obs+(source,))

def copy_native_tables(db, release, staging):
    """Stream normalized rows to temporary CSVs, then bulk-load into explicit SQL types."""
    from contextlib import ExitStack
    with ExitStack() as files:
        writers = {}
        sizes = Counter()
        for key, schema in SCHEMAS.items():
            db.execute(f"CREATE TABLE {key} ({schema})")
            fh = files.enter_context((staging/(key+".csv")).open("w", encoding="utf-8", newline=""))
            writers[key] = csv.writer(fh)

        def write(key, row):
            if r"\N" in row:
                raise ValueError("Null sentinel collision")
            writers[key].writerow(r"\N" if v is None else v for v in row)
            sizes[key] += 1

        release.directory(write)
        release.finances(write)
        release.sparcs(write)
        release.clinical(write)
        for row in release.sources.values():
            write("sources", row)
        for source, counts in release.excluded.items():
            for reason, n in counts.items():
                write("exclusions", (source, reason, n))
    for key in SCHEMAS:
        path = staging/(key+".csv")
        if sizes[key]:
            db.execute(f"COPY {key} FROM ? (FORMAT CSV, HEADER FALSE, NULL '\\N')", [str(path)])
        require(db.execute(f"SELECT count(*) FROM {key}").fetchone()[0] == sizes[key],
                "Bulk import lost rows for " + key)
        path.unlink()


def import_history(db, folder):
    """Retain each reviewed CMS report with its vintage, period and provenance."""
    from . import cms_history as cms

    manifest = json.loads((folder/"manifest.json").read_bytes(), object_pairs_hook=cms.unique_fields)
    path = folder/"cms_reports.parquet"
    require(digest(path) == manifest["files"][path.name], "CMS Parquet digest mismatch")
    catalog = json.loads(cms.SOURCES.read_bytes(), object_pairs_hook=cms.unique_fields)
    available = catalog.pop("sources")
    sources = manifest["sources"]
    require(sources and set(sources) <= set(available) and manifest["catalog"] == catalog
            and manifest["omitted_editions"] == sorted(set(available) - set(sources)),
            "CMS history vintage coverage or catalog mismatch")
    require(manifest["columns"] == cms.MEASURES
            and manifest["transform_sha256"] == digest(Path(cms.__file__)), "CMS transform mismatch")

    seen = set()
    for year, entry in sources.items():
        desc = available[year]
        require(all(entry[k] == v for k, v in desc.items()), "CMS vintage source mismatch")
        sha = entry["sha256"]
        require(re.fullmatch("[0-9a-f]{64}", sha) and sha not in seen
                and (year != "2024" or sha == cms.HCRIS_SHA), "Duplicate or invalid CMS source digest")
        if year == "2024":
            require(entry["bytes"] == 4_153_389 and entry["national_rows"] == 6_109,
                    "CMS FY2024 national file differs from the reviewed snapshot")
        seen.add(sha)
        ts = datetime.fromisoformat(entry["retrieved_utc"])
        require(ts.utcoffset() == timedelta(0) and ts <= cms.utc_now()
                and ts.date().isoformat() >= desc["publisher_modified"], "Invalid CMS retrieval timestamp")

    db.execute("CREATE TABLE cms_history AS SELECT * FROM read_parquet(?)", [str(path)])
    expected = {"vintage_year": "SMALLINT", "report_id": "VARCHAR", "ccn": "VARCHAR",
                "provider_name": "VARCHAR", "fiscal_start": "DATE", "fiscal_end": "DATE",
                "period_days": "INTEGER", "irregular_period": "BOOLEAN", "publisher_modified": "DATE",
                "url": "VARCHAR", "source_sha256": "VARCHAR",
                **{k: "DECIMAL(24,4)" for k in cms.MEASURES}}
    require({r[0]: r[1] for r in db.execute("DESCRIBE cms_history").fetchall()} == expected,
            "CMS history schema mismatch")
    n, ids = db.execute("SELECT count(*),count(DISTINCT report_id) FROM cms_history").fetchone()
    require(n == ids == manifest["rows"], "CMS report count or unique identity mismatch")
    db.execute("ALTER TABLE cms_history ADD PRIMARY KEY (vintage_year, report_id)")
    require(db.execute("""SELECT count(*) FROM cms_history WHERE ccn IS NULL OR provider_name IS NULL
                OR NOT regexp_full_match(report_id, '[0-9]+') OR NOT regexp_full_match(ccn, '[0-9A-Z]{6}')
                OR fiscal_start IS NULL OR fiscal_end IS NULL OR period_days IS NULL OR period_days<=0
                OR fiscal_end-fiscal_start+1<>period_days OR year(fiscal_start)>vintage_year
                OR irregular_period IS DISTINCT FROM (period_days NOT IN (365,366))
                OR publisher_modified IS NULL""").fetchone()[0] == 0, "CMS dates or ID")

    earlier = db.execute("""SELECT vintage_year,report_id,ccn,fiscal_start,fiscal_end,source_sha256
                          FROM cms_history WHERE year(fiscal_end)<vintage_year""").fetchall()
    require(all(cms.prior_period(*r) for r in earlier), "Unexpected CMS prior-period report")
    counts = ",".join(f"count({k})" for k in cms.MEASURES)
    vintages = db.execute(f"""WITH reports AS (
                SELECT *,count(*) OVER (PARTITION BY vintage_year,ccn) AS per_ccn FROM cms_history)
            SELECT vintage_year,url,source_sha256,publisher_modified,count(*),count(DISTINCT ccn),
                   count(DISTINCT ccn) FILTER (WHERE per_ccn>1),sum(irregular_period),
                   sum(year(fiscal_end)<>vintage_year),{counts}
            FROM reports GROUP BY 1,2,3,4""").fetchall()
    require(len(vintages) == len(sources) and {str(r[0]) for r in vintages} == set(sources),
            "CMS history vintage coverage mismatch")
    for year, url, sha, modified, rows, ccns, multiple, irregular, outside, *populated in vintages:
        entry = sources[str(year)]
        require((url, sha, modified.isoformat()) == (entry["url"], entry["sha256"], entry["publisher_modified"]),
                "CMS report source mismatch")
        stats = dict(rows=rows, ccn_count=ccns, multiple_report_ccns=multiple, irregular_periods=irregular,
                     ending_outside_vintage=outside, populated=dict(zip(cms.MEASURES, populated)))
        require(all(entry[k] == v for k, v in stats.items()) and entry["national_rows"] >= rows
                and entry["bytes"] > 0, f"CMS coverage mismatch in {year}")

    if "2024" in sources:
        require(db.execute("""SELECT count(*) FROM cms_fy24 f FULL OUTER JOIN
                (SELECT * FROM cms_history WHERE vintage_year=2024) h USING(report_id)
                WHERE f.report_id IS NULL OR h.report_id IS NULL OR f.ccn IS DISTINCT FROM h.ccn
                OR f.fiscal_start IS DISTINCT FROM h.fiscal_start OR f.fiscal_end IS DISTINCT FROM h.fiscal_end
                OR f.npr IS DISTINCT FROM h.npr OR f.income IS DISTINCT FROM h.income""").fetchone()[0] == 0,
                "CMS FY2024 reports disagree with the reviewed snapshot")
    return {"manifest_sha256": digest(folder/"manifest.json"), "sources": sources,
            "parquet_sha256": manifest["files"][path.name], "rows": n,
            "omitted_editions": manifest["omitted_editions"], "columns": manifest["columns"],
            "catalog": catalog, "transform_sha256": manifest["transform_sha256"]}


def audit(db):
    def one(sql):
        return db.execute(sql).fetchone()

    require(one("""SELECT count(*) FROM sparcs a LEFT JOIN sites b USING(pfi)
                 WHERE b.pfi IS NULL OR ((a.status='reported') <> (a.discharges IS NOT NULL))""")[0] == 0,
            "Orphaned or inconsistent SPARCS cells")
    require(one("""SELECT count(*) FROM coverage c LEFT JOIN
                 (SELECT year,sum(discharges) n,count(*) k FROM sparcs WHERE payer='All' GROUP BY year) m
                 USING(year) WHERE n IS DISTINCT FROM reportable_linked OR k<>reportable_sites
                 OR statewide <> released_pfi+unassigned OR reportable_linked+other_or_withheld<>released_pfi""")[0] == 0,
            "SPARCS reconciliation failure")
    require(one("""SELECT count(*) FROM icr_service s LEFT JOIN icr i USING(certificate,year)
                 WHERE i.certificate IS NULL OR (s.status='reported' AND
                       (s.numerator IS NULL OR s.denominator<11 OR s.numerator>s.denominator))""")[0] == 0,
            "Unmatched ICR service rows")
    require(one("""SELECT count(*) FROM (
                  SELECT pfi,year FROM sparcs GROUP BY pfi,year
                  HAVING count(*)<>6 OR sum(discharges) FILTER(payer='All') -
                    sum(discharges) FILTER(payer<>'All') BETWEEN 1 AND 10)""")[0] == 0,
            "Small SPARCS payer residual")
    require(one("""SELECT count(*) FROM (
                  SELECT certificate,year,service FROM icr_service GROUP BY certificate,year,service
                  HAVING max(denominator)-sum(numerator) BETWEEN 1 AND 10)""")[0] == 0,
            "Small Exhibit 32 payer residual")
    require(one("""SELECT count(*) FROM (SELECT source_id,expected_rows,
                  coalesce(n,0)+coalesce(dropped,0) actual FROM sources
                  LEFT JOIN (SELECT source_id,count(*) n FROM (
                     SELECT source_id FROM clinical UNION ALL SELECT source_id FROM icr
                     UNION ALL SELECT source_id FROM icr_service) GROUP BY source_id) a USING(source_id)
                  LEFT JOIN (SELECT source_id,sum(row_count) dropped FROM exclusions GROUP BY source_id) b
                  USING(source_id)
                  WHERE split_part(source_id,'/',1) IN ('finance','payer','costs','sparcs_diagnosis','sparcs_los'))
                  WHERE expected_rows<>actual""")[0] == 0, "Source row accounting failure")
    directory = one("SELECT count(*),count(DISTINCT certificate),count(DISTINCT ccn),count(ccn) FROM sites")
    paired = one("""SELECT count(*),sum(a.discharges),sum(b.discharges)
                  FROM sparcs a JOIN sparcs b USING(pfi,payer)
                  WHERE a.year=2023 AND b.year=2024 AND a.payer='All'""")
    bronx = one("""SELECT count(*),sum(b.discharges-a.discharges)
                 FROM sparcs a JOIN sparcs b USING(pfi,payer) JOIN sites USING(pfi)
                 WHERE a.year=2023 AND b.year=2024 AND a.payer='Medicaid'
                   AND county='Bronx' AND a.discharges IS NOT NULL AND b.discharges IS NOT NULL""")
    linked = one("""WITH m AS (SELECT certificate,count(*) n FROM sites GROUP BY certificate)
                  SELECT count(*),count(n),sum(CASE WHEN n>1 THEN 1 ELSE 0 END),
                         sum(CASE WHEN n IS NOT NULL THEN net END),sum(net*n)
                  FROM icr LEFT JOIN m USING(certificate) WHERE year=2024""")
    # Independent audited fixtures for this digest-pinned December vintage.
    require(directory == (218,149,121,186), "Directory cardinality drift")
    require(paired == (198,2069563,2162273) and bronx == (10,-1447), "SPARCS regression fixture")
    require(linked == (164,127,44,101159603588,291026511290), "ICR scope drift")
    require(one("SELECT count(*) FROM icr")[0] == 2721, "ICR filing coverage drift")
    return {"directory_sites": directory[0], "distinct_certificates": directory[1],
            "distinct_ccns": directory[2], "sites_without_ccn": directory[0]-directory[3],
            "paired_sites": paired[0], "discharges_2023": paired[1], "discharges_2024": paired[2],
            "bronx_paired_medicaid_change": bronx[1], "verified_2024_certificates": linked[0],
            "linked_2024_certificates": linked[1], "multisite_2024_certificates": linked[2],
            "unlinked_2024_certificates": linked[0]-linked[1],
            "linked_net_revenue_2024": str(linked[3]),
            "overstatement_if_repeated_by_site": str(linked[4]-linked[3])}


def export_tables(db, target, tables):
    out = target/"parquet"
    out.mkdir()
    meta = {}
    for key in tables:
        path = out/(key+".parquet")
        db.execute(f"COPY {key} TO ? (FORMAT PARQUET, COMPRESSION ZSTD)", [str(path)])
        count = db.execute(f"SELECT count(*) FROM {key}").fetchone()[0]
        require(db.execute("SELECT count(*) FROM read_parquet(?)", [str(path)]).fetchone()[0] == count,
                f"Parquet row mismatch for {key}")
        for left, right in ((key, "read_parquet(?)"), ("read_parquet(?)", key)):
            diff = f"SELECT * FROM {left} EXCEPT ALL SELECT * FROM {right}"
            require(not db.execute(f"SELECT 1 FROM ({diff}) LIMIT 1", [str(path)]).fetchone(),
                    f"Parquet content mismatch for {key}")
        columns = {r[0]: r[1] for r in db.execute("DESCRIBE " + key).fetchall()}
        meta[key] = {"rows": count, "columns": columns, "sha256": digest(path)}
    return meta


def build(site, out, cms_history=None):
    site, out = Path(site).resolve(), Path(out).resolve()
    require(not out.exists(), "Choose a fresh output directory")
    require(not out.is_relative_to(site), "Do not modify reviewed inputs")
    if cms_history is not None:
        cms_history = Path(cms_history).resolve()
        require(not out.is_relative_to(cms_history), "Output must be separate from CMS history")
    release = Release(site)
    engine = duck()
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent, prefix=".lake-") as stage:
        staging = Path(stage)
        target = staging/"ready"
        target.mkdir()
        path = target/"atlas.duckdb"
        manifest = {"schema": 1, "release": RELEASE, "duckdb": VERSION,
                    "input_digest_index_sha256": digest(site/"data/digests.json"),
                    "warehouse_code_sha256": digest(Path(__file__)),
                    "scope": "Private offline research artifacts. No clearance for public redistribution."}
        tables = list(SCHEMAS)
        with engine.connect(str(path), config={"threads": 2, "autoinstall_known_extensions": False,
                                               "autoload_known_extensions": False}) as db:
            db.execute("LOAD parquet")
            copy_native_tables(db, release, staging)
            if cms_history is not None:
                manifest["cms_history"] = import_history(db, cms_history)
                tables.append("cms_history")
            manifest["checks"] = audit(db)
            manifest["tables"] = export_tables(db, target, tables)
            manifest["exclusions"] = db.execute("SELECT * FROM exclusions ORDER BY 1,2").fetchall()
            db.execute("CHECKPOINT")
        manifest["database_sha256"] = digest(path)
        manifest["created_utc"] = datetime.now(timezone.utc).isoformat()
        (target/"manifest.json").write_text(json.dumps(manifest, indent=2, sort_keys=True), encoding="utf8")
        require(not out.exists(), "Concurrent output directory detected")
        target.rename(out)
    return manifest


def main():
    cmd = argparse.ArgumentParser(description=__doc__)
    cmd.add_argument("--site", type=Path, required=True)
    cmd.add_argument("--out", type=Path, required=True)
    cmd.add_argument("--cms-history", type=Path)
    args = cmd.parse_args()
    report = build(args.site, args.out, args.cms_history)
    print(json.dumps(report["checks"], indent=2))


if __name__ == "__main__":
    main()
