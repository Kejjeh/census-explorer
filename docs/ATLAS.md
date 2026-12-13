# New York Hospital Atlas workbench

This is an offline, additive companion to the reviewed December 2026 hospital export. The code-only review branch is based on Census Explorer main. It does not include the original hospital pipeline, raw records, cached releases or a deployment. The integrated release branch also builds this view during a full site build.

## Reproduce a standalone page

Use Python 3.11 or newer, Node 22 or newer for checks, an existing reviewed site root with `data/digests.json`, `data/hospitals/compare`, `data/hospitals/peers` and the matching [CMS cost report CSV](https://data.cms.gov/sites/default/files/2026-10/46b1f5a0-a9dd-4431-beee-2ee7194b4135/CostReport_2024_Final.csv). The assembler checks the CSV against the approved SHA-256 and cross-checks its NY provider identifiers and revenue against the reviewed reports. No dependency installation or live download occurs during the build.

```sh
python -B -m census_explorer.atlas --site /path/to/reviewed/site --hcris /path/to/CostReport_2024_Final.csv --out atlas.html
python -B -m unittest tests.test_atlas
node --test tests/js/hospital-atlas.test.js
node tests/atlas_release.cjs atlas.html
```

The output must be new and outside the reviewed site. Open it in a browser. Links to the older detailed tables go to the public Atlas when using a local file. The release check executes the view functions against the embedded records with a minimal document stub. Check responsive layout, keyboard navigation, print and downloads in a browser before release.

## Review the eight areas

1. Search a site by name, system, city or facility ID. Profiles include payer composition, diagnosis groups, length of stay, safety, survey results, financial history, capacity and available affiliation history.
2. Explore matched facilities over two years. The Bronx Medicaid preset should return 10 matched sites and a decline of 1,447 discharges from 2023 to 2024. Financial and readmission changes have separate reporting scopes.
3. Inspect 2010–24 ICR filings. Exclude disputed and ambiguous certificates. Report patient service income divided by positive net patient service revenue. This is a patient service margin. A missing result stays missing. Current ratios come from the separate FY 2024 CMS report.
4. Compare sites using a shared tray or filter by type and size, geography, resident FTEs, ownership or system. Median, descending rank and midrank percentile include the focus if reported. A shared certificate or Medicare CCN counts once for metrics at that level.
5. Use Maps to inspect local supply and 2019–23 ACS estimates with margins of error. Staffed beds use a December 2026 snapshot. Local residents and discharges describe different populations.
6. Inspect Medicaid revenue, Medicare DSH adjustment, indirect medical education and uncompensated care separately. No directed-payment amount is inferred. These figures cannot be added together to calculate assistance.
7. Patient markets calculates straight-line distance between sites and share of facility volume by county. Load origins explicitly requests a statewide aggregate from NYSDOH. The result must reconcile with the release statewide and per site. Suppress cells below 11 with secondary suppression for a single small cell. Unknown and out-of-state prefixes stay out of origin rankings. ZIP prefixes do not identify individual addresses. The tool cannot estimate driving times or clinical suitability.
8. Save sites locally and generate print, HTML and Excel XML reports. The watchlist flags changes of at least 10% from a positive prior count. A flag is a review cue. The workbook preserves each reporting unit on its own sheet.

## Public release checks

Use a verified checkout of the December Pages release and a new staging directory. These commands only prepare and verify files. They do not modify the existing checkout or push anything.

```sh
python -B -m census_explorer.atlas_pages --site /path/to/december/pages --hcris /path/to/CostReport_2024_Final.csv --out staging
node tests/atlas_pages.cjs /path/to/december/pages staging
```

The seven-file overlay replaces the hospital directory, four supporting navigation headers and the digest inventory, then adds the public dashboard. It reads 21 pre-existing release tables from the same origin and checks each digest. The public view and workbook mask small SPARCS counts and extra payer cells. The existing underlying public tables are unchanged. Inpatient volume comparisons flag a possible partial baseline using the HFIS opening date. This can reflect a new identifier, and prior campuses may appear under different identifiers.

Explore links can carry county, payer, start year, end year and sort order. Saved lists remain local. The 2024 SPARCS API field for three-digit origins is `zip_code`. Check the live request after each annual refresh.

## Weekly source review

The source review workflow runs at 13:17 UTC on Mondays once installed on the default branch. Manual retrieval is explicit.

```sh
python -B -m census_explorer.atlas_refresh --fetch --out review-candidate
```

It retrieves NYSDOH catalog metadata for HFIS, certification, SPARCS and capacity, plus the latest statewide capacity response. It records checksums, a timestamp, source URLs and a coverage report. Review dated coverage against the existing release before promoting any candidate. A new source date may be partial. Changes to CMS, annual filings, Census products, payer categories and release periods require a separate review. The workflow never modifies release pins, site files or Pages. No patient-level data are required.
