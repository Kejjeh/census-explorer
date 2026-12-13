# Offline hospital warehouse

The warehouse is a private build artifact. Do not commit the database, Parquet files, raw inputs, generated digests or derived files to a publishing branch. The browser and existing Atlas builder have no DuckDB dependency. Data in this research build remain subject to review before any share or export.

## Build and inspect

Use Python 3.11 or later and `duckdb==1.5.2` in the optional analytics environment. Use the original reviewed December site with `data/digests.json`. All paths below are examples relative to the workbench root. The builder never downloads data or installs extensions. Use a different empty destination name for each run. The parent directory may exist. The destination itself must be new.

```sh
python -B -m unittest tests.test_warehouse
python -B -m census_explorer.warehouse --site /path/to/december/pages --out ../work/lake2
```

For a reviewed [CMS history build](CMS_HISTORY.md) use the directory containing `cms_reports.parquet` and its companion `manifest.json`. Produce the CMS panel with the same checkout as the warehouse so the transform digest matches. Omit this option when the panel is unavailable.

```sh
python -B -m census_explorer.warehouse --site /path/to/december/pages --cms-history ../work/cms1 --out ../work/lake-history
```

The output contains `atlas.duckdb`, one compressed file per table in `parquet/` and `manifest.json`. The manifest records the pinned release, code digest, optional history hashes, schema, exclusions, table counts, checks and artifact digests. The staged build is promoted only after all source checks, primary keys, reconciliation fixtures and bidirectional Parquet content comparisons succeed. An interrupted build cannot overwrite an earlier release. Build times and binary layout can vary across runs. Reproduce logical rows and their coverage, then verify each build's own digests.

```python
import duckdb
with duckdb.connect("../work/lake2/atlas.duckdb", read_only=True) as db:
    print(db.sql("SELECT * FROM coverage ORDER BY year"))
    print(db.sql("""
        SELECT year, count(*) AS filers, sum(net) AS linked_net_revenue
        FROM icr
        WHERE certificate IN (SELECT certificate FROM sites)
        GROUP BY year ORDER BY year
    """))
```

Use a semijoin as in this example. Summing a financial metric on a campus join duplicates every shared certificate. This is a current-directory retrospective, so a 2010 certificate without a current match stays in the full ICR table. Current mapping alone does not establish the historical campus roster.

## Tables and measurement scope

All identifiers are text. Fiscal year, discharge year, snapshot date, effective date and source release are distinct. Each database contains a single reviewed release.

| Table | Key and scope | December release results |
|---|---|---|
| `sites` | Current PFI, from the comparison directory, with a checked county FIPS and operating certificate. ZIP, current CMS number, system, point and opening date are descriptive. | 218 sites, 149 certificates, 121 distinct linked CCNs on 186 sites, 32 without a CCN. Two sites have no point. |
| `icr` | Certificate and filing year, 2010–2024. Nominal USD in `gross`, `net`, `expense` and `result` from Exhibit 26A. General Fund `assets` and `liabilities` from Exhibit 23. `margin` is service result divided by positive net patient revenue, in fraction units. | 2,721 unique verified filings from 2,722 inputs. One disputed filing excluded. 18 null margins. The service margin is distinct from total profitability or solvency. |
| `icr_service` | Certificate, year, service and payer from Exhibit 32. Original payer terms are preserved, including managed care distinctions. `unit` is days or discharges. `share` is a fraction of the service-specific denominator. | 239,288 rows after excluding 68 disputed cells. 115,011 reported, 90,092 unreported, 28,042 withheld and 6,143 unreconciled or small-denominator cells. |
| `sparcs` | PFI, year and primary payer, 2009–2024. Inpatient stays include repeat stays. `All` is the total. The five other groups are Commercial, Other government, Medicaid, Medicare, Other. | 3,134 reportable site-years and 18,804 rows, including 1,789 withheld payer rows. Use `status='reported'` in comparisons and avoid summing the total with its components. |
| `coverage` | Discharge year. `statewide` includes unreleased PFIs. `released_pfi` excludes the unassigned amount. `reportable_linked` is the retained current-directory subset. `other_or_withheld` is the rest of the released count. | 2024 statewide 2,196,737, unassigned 5,295, released 2,191,442, reportable linked 2,165,147. Of those 200 sites, 198 have a reportable total in both 2023 and 2024. |
| `clinical` | PFI, year, family, code and severity. CCSR diagnosis and LOS categories cover 2024. APR-DRG severity covers 2009–2017 and 2021 only, with per-discharge mean cost and charge in USD. `directory_linked` indicates membership in this release. | 20,282 CCSR, 5,443 LOS and 390,201 APR-DRG rows after masking. Eight rows representing four ambiguous 2021 DRG 956 keys were quarantined. |
| `staffed` | PFI and observed date. Total staffed acute beds on December 11, 2026. | 210 available, 8 missing. |
| `certified` | PFI, release snapshot date, bed category and certification type. `effective_date` can precede the snapshot. | 1,136 rows. Do not treat certified categories as staffed or available capacity. |
| `cms_fy24` | FY2024 public-use report ID with provider CCN and actual fiscal dates, beds, available bed days and financial values. | 187 NY reports. 121 CCNs appear in the current comparison directory. |
| `cms_history` | Optional vintage year and report ID. All 26 columns include provider identity, period bounds and flags, provenance and 15 decimal measures. | The reviewed FY2024 edition contains 187 NY reports across 187 CCNs. Fifty periods end in 2025 and five have lengths other than 365 or 366 days. The full [2011–24 panel](CMS_HISTORY.md) contains 2,853 NY reports, including 85 irregular periods. Verify the edition list in each build. |
| `sources` and `exclusions` | Source identifier with release artifact path, SHA-256, known upstream URL, input digest, retrieval time, expected rows and scope. Exclusion counts by source and reason. | 65 artifact records and 23 exclusion groups in the base build. |

## Validation and limitations

- The optional CMS checks compare the source catalog, file digests, retrieval dates, edition coverage, report identities, fiscal windows, irregular-period flags and measure completeness. Duplicate source hashes and duplicate report IDs across editions require investigation. The importer rejects unknown years and dates outside the interval from publication to import. Every FY2024 report must reconcile by ID, CCN, start date, end date, net patient revenue and net income with `cms_fy24`, including missing values. Its pinned national CSV has 4,153,389 bytes and 6,109 reports. For other editions, independently verify national file sizes and counts before accepting the review pins.
- Never stack overlapping `cms_history` and `cms_fy24` reports or sum CCN values across linked PFIs. The reviewed FY2024 edition has 163 populated NY net patient revenue values totaling $108,015,886,135 and 181 populated net income values totaling $4,520,255,032. These checks cover different reporting groups and do not establish a statewide margin or a longitudinal trend.
- The release ID is `hospitals-20261212T234725+0000`. The registry and two table indexes have pinned hashes in the module. Every consumed asset must match its pinned index and the release inventory. A refresh must review the schemas, pin new hashes, regenerate independent fixtures and preserve the previous release.
- `sites` uses `registry` plus `directory`. `sparcs` combines the checked `mix` and the annual `sparcs/YYYY` rows for coverage. Other measured tables include `source_id`. Where source metadata refer to another query digest, the retrieval time is deliberately null. A build timestamp never substitutes for a source retrieval date.
- SPARCS, clinical and Exhibit 32 measures suppress counts from 1 through 10. If the sum of small cells would reveal a residual from 1 through 10, withhold the smallest remaining count of at least 11. This may suppress additional results compared with the original display. Withheld values cannot be treated as zeros. The rule applies to discharge and service counts, not bed capacity or dollars. No independent public-release permission is inferred.
- Reported Exhibit 32 cells require a service denominator of at least 11, matching numerator sum and valid reported shares. A missing or invalid line remains explicitly tagged. The unit and service label must match for a trend. Changes in payer conventions can break comparisons even when measures appear similarly named.
- The 2024 CCSR and LOS inputs each reconcile to all released PFI totals before masking. LOS `120+` is an open upper group. In 2021, 203 of 204 PFIs in both raw APR-DRG and SPARCS payer tables had differing discharge totals before masking. Never subtract one from the other or use a common coverage denominator. Compare identical year, code and severity only. Do not infer patient origin, individual movement or joint payer-by-diagnosis counts.
- The checked pair covers 2,069,563 stays in 2023 and 2,162,273 in 2024. The 10 matched Bronx Medicaid sites changed by −1,447. In 2024 only 127 of 164 verified ICR certificates link to current sites, including 44 with multiple sites. Net patient service revenue on that matched set is $101,159,603,588. Repeating filings per site would overstate the sum by $189,866,907,702.
- Local tests use synthetic failure cases for invalid counts, duplicates, checksum damage, output protection, CMS identifiers and Parquet round trips. The December release counts above were separately exercised on actual reviewed files. Run `python -B -m unittest tests.test_warehouse` followed by a full build to verify an environment. SQL-specific unit tests skip when DuckDB is absent.
