# Annual CMS hospital cost reports

The [CMS Hospital Provider Cost Report](https://data.cms.gov/provider-compliance/cost-reports/hospital-provider-cost-report) contains selected measures from Form CMS-2552-10. Use the [methodology](https://data.cms.gov/resources/hospital-provider-cost-report-methodology) and [version listing](https://data.cms.gov/provider-compliance/cost-reports/hospital-provider-cost-report/api-docs) to review each release. The archived December 11, 2026 [CMS catalog](https://data.cms.gov/data.json) supplied the 14 annual distribution URLs for 2011–2024 in [the source inventory](../../config/cms_history_sources.json). The inventory records the catalog checksum. Only a reviewed local CSV contributes observations.

## Baseline and limits

The [complete source audit](https://github.com/Kejjeh/census-explorer/actions/runs/49151958008) verified the 14 original CSVs against [independent checksums and row counts](../../config/cms_review.json). There are 86,212 national report rows and 2,853 unique New York reports across 236 provider numbers. Of these, 85 cover periods other than 365 or 366 days. Two especially short reports ended in December of the preceding calendar year. The 2012 edition includes report 7716 for CCN 330409. The 2019 edition includes report 671156 for CCN 331320. These exact identifiers, dates and edition digests are accepted. Unexpected prior periods still fail. Never treat a short period as annual.

### Full backfill

Use the pinned analytics environment and choose a fresh working directory for each build. The first command downloads 14 public CMS files, reviews their bytes and counts, and creates originals, time-stamped pins and the full Parquet panel. The second command combines that panel with the original Atlas release. The third reruns the offline audit from the original files.

```sh
python -B -m census_explorer.cms_backfill --fetch --out ../work/cms-all
python -B -m census_explorer.warehouse --site "$SITE" --cms-history ../work/cms-all/panel --out ../work/full-warehouse
python -B -m tests.verify_platform --site "$SITE" --hcris ../work/cms-all/originals/CostReport_2024_Final.csv --inputs ../work/cms-all/originals --pins ../work/cms-all/pins.json --out ../work/full-audit
```

The full source review executes separately from general tests. It compares the panel with direct DuckDB reads of every CSV and exercises the browser parser. The runner retains no dataset artifact. To replay locally without network, use `python -B -m census_explorer.cms_backfill --inputs ../work/cms-all/originals --out ../work/cms-replay` and keep the original pins beside the originals directory.

On [Finances](https://kejjeh.github.io/census-explorer/intelligence/#finance?site=1176), choose three years or the full series. The browser requests the national files only on demand, validates the published hashes and coverage and displays the currently linked CCN. It retains multiple filings separately. A broken or changed source cannot silently replace a reviewed one.

The 2024 release contains 6,109 national reports and 187 New York reports across 187 CCNs. Fifty New York fiscal years ended in 2025 and five reporting periods had lengths other than 365 or 366 days. The sum of net patient revenue across 163 populated New York reports was $108,015,886,135. Net income summed to $4,520,255,032 across 181 populated reports. These totals are reconciliation checks across differing coverage and reporting periods.

## Optional retrieval for review

From a network-enabled environment, request the 13 earlier editions explicitly. The first command only runs offline tests. The second downloads files into a new private folder. Add `--years 2022 2023` to request only those two files.

```sh
python -B -m unittest -v tests.test_cms_acquire tests.test_cms_history
python -B -m census_explorer.cms_acquire --fetch --out ../work/cms-candidates
```

The command uses HTTPS on data.cms.gov with the pinned inventory, a 60-second socket timeout and a 20 MiB limit per CSV. It rejects redirects, failed or incomplete responses, malformed CSVs and incompatible schemas. An unsuccessful batch leaves the final folder absent. Source changes require further review. The acquisition tests use synthetic bytes and a mocked connection.

The new folder contains original CSVs and an unreviewed `candidate.json` with acquisition times, digests and coverage. Independently check the edition, national and NY row counts, fiscal periods, fields and totals against CMS. Only after review, save the approved entries from the nested `pins` object as a separate private `reviewed.json`. Point `--inputs` at a directory containing only those approved annual CSVs. The candidate envelope cannot be used directly as pins. This command never builds or publishes the warehouse.

## Build from reviewed inputs

Use Python 3.11 or later and PyArrow 23.0.1. Run from the code root. Inputs stay outside the tracked repository. These operations work offline.

```sh
python -B -m unittest -v tests.test_cms_history
python -B -m census_explorer.cms_history --hcris /path/to/CostReport_2024_Final.csv --out ../work/cms1
python -B -m census_explorer.warehouse --site /path/to/december/pages --cms-history ../work/cms1 --out ../work/lake-history
```

The original FY2024 checksum and retrieval instant are pinned to the previously reviewed Atlas input. The source CSV must match those bytes. The destination must be new. The module checks the national CSV structure and builds New York report rows with explicit types. It verifies the Parquet round trip before moving the staged output into place. The manifest captures source digests, retrieval times, issuer metadata, the transformation digest, field mappings, coverage, omitted editions and the output checksum.

To extend coverage, download each desired edition from the official source inventory into a private folder using its original file name. Preserve the raw files and capture the acquisition instant in UTC. Reconcile the release, headers, row totals, date coverage and financial totals against that edition before reviewing its digest. For a new distribution or a field definition change, review and version the catalog and parser first. Never silently substitute a similarly named file.

For each approved download, supply one JSON entry per year in a separate local pins file. The example contains placeholders.

```json
{
  "2023": {
    "url": "https://data.cms.gov/sites/default/files/2026-10/e48e1326-aeeb-4ad4-acf6-a506871b6d20/CostReport_2023_Final.csv",
    "sha256": "<reviewed sha256 of the original CSV>",
    "retrieved_utc": "<ISO 8601 UTC timestamp of retrieval>"
  }
}
```

```sh
python -B -m census_explorer.cms_history --hcris /path/to/CostReport_2024_Final.csv --inputs /path/to/earlier-csvs --pins /path/to/reviewed.json --out ../work/cms2
```

## Semantics and checks

- The key is the edition year and report number. CCNs and report IDs remain text. Multiple filings per CCN stay separate. A campus join may repeat a provider amount. Use provider-level aggregates and dated, validated links.
- The fiscal start and end are inclusive dates. The edition year describes the publisher's grouping. Use the actual exposure dates for comparisons and the public release vintage for as-of tests. An updated historical series can include information unavailable in a prior forecast year.
- Financial amounts use reported dollars. Payroll FTE is a staffing measure. Nulls, negative balances and explicit zeros remain distinct. A negative or zero denominator makes a liquidity ratio unsuitable for comparison. The panel does not assign solvency grades.
- A 365–366 day period can still be off calendar. Review short or long periods, scope changes and revisions before calculating trends. Do not impute missing values from adjacent periods.
- Each CMS source is checked for duplicate report IDs, missing required fields, truncated rows, fiscal intervals, exact decimal representation and its pinned SHA-256. The warehouse has additional source and identity checks. A checksum proves byte identity to the reviewed file. Source completeness still requires independent review.
