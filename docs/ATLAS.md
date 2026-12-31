# Inside New York Hospitals workbench

For a hospital preview from a normal GitHub clone, use [the development guide](platform/DEVELOPMENT.md). The workbench stages the reviewed Atlas from pinned Pages files. The [December generator archive](https://github.com/Kejjeh/census-explorer/tree/283395f9042519fd3936c778faf6c8516f23551a) preserves the original directory source and configuration. The instructions below cover a separate full Atlas rebuild requiring additional inputs.

## Reproduce a standalone page

Use Python 3.11 or newer, Node 22 or newer for checks, an existing reviewed site root with `data/digests.json`, `data/hospitals/compare`, `data/hospitals/peers` and the matching [CMS cost report CSV](https://data.cms.gov/sites/default/files/2026-10/46b1f5a0-a9dd-4431-beee-2ee7194b4135/CostReport_2024_Final.csv). The assembler checks the CSV against the approved SHA-256 and cross-checks its NY provider identifiers and revenue against the reviewed reports. No dependency installation or live download occurs during the build.

```sh
python -B -m census_explorer.atlas --site /path/to/reviewed/site --hcris /path/to/CostReport_2024_Final.csv --out atlas.html
python -B -m unittest tests.test_atlas
node --test tests/js/hospital-atlas.test.js
node --test tests/js/hospital-v3.test.js
node --test tests/js/hospital-markets.test.js
node tests/atlas_release.cjs atlas.html
```

The output must be new and outside the reviewed site. Open it in a browser. Links to the older detailed tables go to the public Atlas when using a local file. The release check executes the view functions against the embedded records with a minimal document stub. Check responsive layout, keyboard navigation, print and downloads in a browser before release.

## Review the eight areas

1. Search a site by name, system, city or facility ID. Each profile opens with the state record from NYSDOH HFIS: operator, main site, linked hospitals, and each certified bed category and service with its effective date. Certified beds are never totaled or mixed with staffed beds. An opening date of 01/01/1901 is a placeholder and shows as unknown. Medicare data follows the [reviewed provider links](platform/ENTITY_LINKS.md). Profiles also include payer composition, diagnosis groups, length of stay, safety, survey results, financial history, capacity and available affiliation history.
2. Explore matched facilities over two years. The Bronx Medicaid preset should return 10 matched sites and a decline of 1,447 discharges from 2023 to 2024. Financial and readmission changes have separate reporting scopes.
3. Inspect 2010–24 ICR filings. Exclude disputed and ambiguous certificates. Report patient service income divided by positive net patient service revenue. This is a patient service margin. A missing result stays missing. Current ratios come from the separate FY 2024 CMS report.
4. Compare sites using a shared tray or filter by type and size, geography, resident FTEs, ownership or system. Median, descending rank and midrank percentile include the focus if reported. A shared certificate or Medicare CCN counts once for metrics at that level.
5. Use Maps to inspect local supply and 2019–23 ACS estimates with margins of error. Staffed beds use a December 2026 snapshot. Local residents and discharges describe different populations.
6. Inspect Medicaid revenue, Medicare DSH adjustment, indirect medical education and uncompensated care separately. No directed-payment amount is inferred. These figures cannot be added together to calculate assistance.
7. Patient markets calculates straight-line distance between sites and share of facility volume by county. Load origins explicitly requests a statewide aggregate from NYSDOH. The result must reconcile with the release statewide and per site. Suppress cells below 11 with secondary suppression for a single small cell. Unknown and out-of-state prefixes stay out of origin rankings. ZIP prefixes do not identify individual addresses. The tool cannot estimate driving times or clinical suitability.
8. Save sites locally and generate print, HTML and native Excel (.xlsx) reports. The watchlist flags changes of at least 10% from a positive prior count. A flag is a review cue. The workbook preserves each reporting unit on its own sheet.

## Interactive analysis

- [Patient markets](https://kejjeh.github.io/census-explorer/atlas.html#markets/1176) supports six annual NYSDOH SPARCS aggregates from 2019 through 2024. The initial preview shows hospital totals for all origins. A load action requests statewide grouped counts. No selected hospital or ZIP is included in the request. Shared links restore filters. In the destination view, divide the origin and hospital count by all discharges from that three-digit ZIP prefix. In the origin view, divide it by all discharges from the hospital. The denominator includes unlisted destinations or origins. Changes are percentage points. Discharge counts can include repeat visits.
- The map uses the median latitude and longitude of mapped NYSDOH facilities sharing a ZIP prefix. These points approximate geography. County outlines provide orientation and the lines connect origin and destination markers. Prefixes without coordinates can still appear in the ranked table and exported workbook. No address, individual route or travel time is inferred.
- Explore separates a paired payer change into an overall volume effect at the initial payer share and the remaining mix effect. The first effect is rounded to whole stays and the residual balances to the reported change. Both financial and utilization explanations are arithmetic, with no causal attribution.
- Emergency care separates the 2025 CMS ED visit duration from NYSDOH quarterly ED encounters and adult acute bed snapshots. The quarterly display omits calendar-year rows and hides small and complementary counts. Occupancy is the median of daily occupied-to-staffed ratios in the 30 or 90 calendar days ending with the latest state snapshot. Identical observations count once. Days with conflicting values, missing observations or zero staffed capacity are omitted for that facility. Coverage and the count at or above 90% are descriptive.
- Case costs match APR-DRG, severity and year. Each contributing cell requires 11 or more stays. The expected cost uses discharge-weighted means from at least three other facilities, weighted by the focus hospital's own counts. The index is 100 times observed over expected. Residual clinical and geographic differences remain.
- Funding distinguishes announced awards from preliminary ceilings and reported Medicare cost-report amounts. The event history combines registry openings, selected transfers, CMS provider transactions and certificate-of-need status dates. Closure and award coverage is partial. Project costs are proposed amounts. Workforce shows reporting-provider FTEs and salaries, plus NYSDOH staffing-plan links where verified.
- Prices covers three Stony Brook hospitals. Keep plan, setting, billing code, modifier and charge type together. A percentage, formula or absent row cannot be used as a negotiated dollar amount. The published amounts do not estimate patient liability.

## Payer markets and change analysis

Open the [Bronx Medicaid comparison](https://kejjeh.github.io/census-explorer/atlas.html#markets/1176?zip=104&payer=Medicaid&year=2024&base=2023&view=change). Load the selected pair or all six years. The state receives a query for counts grouped by ZIP, permanent facility ID and primary payer. No link contains underlying records. A shared link restores the payer, area, focus, comparison, view and map controls. It never initiates a query.

Each year's aggregate must reconcile to the archived SPARCS statewide count and the available linked hospitals. The three payer groups also reconcile to separately pinned statewide counts and each reportable site count of at least 11. The pinned counts are sums over the annual payer summaries in the December release. They include destinations outside the current directory. Medicaid and Medicare use their matching primary categories. Commercial combines Blue Cross/Blue Shield and Private Health Insurance. Unspecified managed care is part of the all-payer total only. An unverified response cannot populate payer markets. A separate retry can request an all-payer matrix.

Small counts, complementary cells and unreportable origins remain blank. Additional masking protects the hospital total when only one origin is withheld. For each hospital and ZIP, the payer display also checks the difference from the all-payer total and the remainder after subtracting visible payer categories. This display policy is distinct from the state's underlying public file.

On GitHub Pages, ordinary loads last for the current tab session. **Load & keep 6 years** opts into a browser-local copy after all six years pass validation. It stores masked counts for numeric ZIP prefixes, their area totals and reportable directory sites. The browser checks the checksum, release identity, age and count bounds on the next visit to Patient markets. It discards stale copies after 30 days on access. **Clear saved data** removes that copy immediately and leaves results open until reload. Browser settings can prevent or discard storage. The saved copy never travels with a link. The standalone file uses memory only.

The [Service area view](https://kejjeh.github.io/census-explorer/atlas.html#markets/1176?zip=104&year=2024&base=2023&payer=Medicaid&view=areas) ranks the selected hospital’s reportable origins by absolute change in discharge count, with current-only areas last. The map encodes the hospital’s share of each area and its change in percentage points. Matched coverage divides current stays in paired areas by the site’s current total for the selected payer. This lets readers judge how much of that volume is comparable. Missing and suppressed origins never count as zero. The site change includes all origins. Select a prefix for the area-volume and share calculation. The Changes sheet in this view follows the hospital across paired areas.

- **Flow map** ranks hospitals for an origin or origins for a hospital. The denominator always includes records outside the visible frame and the published rankings. Each year button changes the selected year. Selecting the comparison year exchanges the two endpoints.
- **Share changes** uses all discharges in the ZIP prefix and selected payer as the area volume. Multiply the initial hospital share by the final area volume and round once to estimate stays at constant share. Subtract the starting count for the area volume effect. Subtract the estimate from the final count for the share effect. Together they equal the observed change. Changes in market share use the unrounded fractions. The ranking includes matched destinations only. The calculations cannot tell whether individual patients switched hospitals.
- **Head to head** compares two facility identifiers using identical denominators. The gap is the first share minus the second in percentage points. Annual charts break at missing observations. The shared service area table only includes ZIP prefixes with reportable counts at both facilities for that year. Shared ownership does not merge facilities.
- **Market brief** puts the selected hospital, comparison site, volume and share effects, leading destinations, payer table and sources into a print layout. By default, the other line represents the highest-volume alternative with a reportable count for that payer and area. Change the comparison hospital to choose another. Save HTML for a script-free snapshot or use Print / PDF. Shared links require a fresh load. The saved HTML chart only includes years that were loaded at export.
- **Excel** preserves the selected filters, reportable flows, paired changes and payer detail. The head-to-head workbook adds a fifth sheet with matched areas. Shares are numeric values in 0–100 units. Unloaded years remain absent. Only the browser generates the workbook.

## Public release checks

Use a verified checkout of the December Pages release and a new staging directory. These commands only prepare and verify files. They do not modify the existing checkout or push anything.

```sh
python -B -m census_explorer.atlas_pages --site /path/to/december/pages --hcris /path/to/CostReport_2024_Final.csv --out staging
node tests/atlas_pages.cjs /path/to/december/pages staging
node tests/atlas_release.cjs atlas.html /path/to/december/pages
```

The overlay replaces the hospital directory, four supporting navigation headers and the digest inventory, then adds the public dashboard and four model lab files. The dashboard loads a subset of 21 pre-existing release tables from the same origin and checks each digest. Explore starts with the payer table and the two selected filing years when available. A direct Patient markets link starts with the payer table and county geometry. Hospital profiles request the full filing history, site history and clinical details. The financial workbook waits for all 15 filing years. Concurrent views share outstanding requests. A failed verification can be retried. Case costs, prices and projects are verified on demand against their release hashes.

Run `node --test tests/js/hospital*.test.js` for the hospital checks. The Pages test compares 14 cold views and a filtered view to a full load, then checks concurrent navigation and export. The optional second release test argument serves the local peer tables through an offline fixture for the case mix, pricing, project and Excel checks. The public view and workbook mask small SPARCS counts and extra payer cells. The existing underlying public tables are unchanged. Inpatient volume comparisons flag a possible partial baseline using the HFIS opening date. This can reflect a new identifier, and prior campuses may appear under different identifiers.

Explore links can carry county, payer, start year, end year and sort order. Saved lists remain local. The 2024 SPARCS API field for three-digit origins is `zip_code`. Check the live request after each annual refresh.

### Interpreting ZIP trends

The Service area table adds a trend beside each ZIP with at least three reportable years. Each line covers 2019 through 2024 with its own scale from zero to the highest available count for that area. Compare shapes across rows and use the labeled counts for magnitude. Lines break at missing or withheld years. Small shares use additional decimal places and changes below 0.005 percentage points use a direction and a bound. Workbook values retain their original precision.

## Model lab

Open [Model lab](https://kejjeh.github.io/census-explorer/models/) and run the historical test. The page reads the existing Atlas directory and verifies the December 2026 SPARCS table against its pinned SHA-256 digest. There is no additional release dataset. A Web Worker trains all methods locally and retains results in tab memory. The code uses the browser platform without package dependencies.

Run the following offline from the repository root. The release fixture must contain the December comparison table.

```sh
node --test tests/js/hospital-models.test.js
node tests/atlas_models.cjs /path/to/december/pages
```

The current facility panel spans 2009–2024. Eligibility uses three prior reportable annual observations, at least 500 discharges for all payers and 100 for the requested target in each prior year, plus three reportable primary payer shares at the latest prior year. Each prediction uses prior log volume, two prior annual growth rates, and the latest prior shares for Medicaid, Medicare and commercial coverage. Payer-specific runs add the same three volume features for that payer. A missing outcome receives no score. The retained current directory can underrepresent closures and identifier changes. Reportable volume is a count of stays. A fall of at least 5% is an exploratory operational threshold.

For each successive test from 2019 to 2024, train on 2012 through the previous year and standardize using that training sample. Baselines carry forward the latest count or use the pooled training event frequency. Score each site-year equally. Compare pooled 2019–23 MAE for volume and Brier loss for probabilities, including the baselines in selection. Display the best learned method on entry even when the baseline wins. Identify the actual validation selection separately. Report 2024 on its own. Choosing a model after examining the final year would turn that analysis into exploration. The test is retrospective, uses revised releases, and targets recurring sites. It cannot estimate generalization to hospitals without history. Shared system shocks, reporting changes and rare events complicate interpretation.

See the in-page methods for fitting settings. Classification log loss clips probabilities to [0.000001, 0.999999]. AUC awards tied positive-negative pairs half credit. For descriptive peer groups, K-means uses prior profiles from the entire eligible year, capped at ±3 standardized units to reduce the influence of outliers. Its four groups are a fixed exploratory choice. The test suite perturbs all final outcomes to check prediction and grouping invariance. It independently recomputes baseline errors from release counts and renders all four target series, six test years and three analysis views.

For a selected annual comparison, subtract the baseline loss from the model loss within each site. Resample those paired differences with replacement 2,000 times using a fixed seed and show the central 95% of the means. This is a site-composition sensitivity check conditional on the fitted models. It omits shared system effects, estimation uncertainty and changes in future years. No statistical significance claims or corrections for exploring multiple models are implied.

Before advancing the release, review group definitions, masking, cohort coverage and calendar windows. Update the digest only after validation. Recheck baseline scores against the source and reserve a new evaluation year if tuning a model on previously inspected results.

## Weekly source review

The source review workflow runs at 13:17 UTC on Mondays once installed on the default branch. Manual retrieval is explicit.

```sh
python -B -m census_explorer.atlas_refresh --fetch --out review-candidate
```

It retrieves NYSDOH catalog metadata for HFIS, certification, SPARCS and capacity, plus the latest statewide capacity response. It records checksums, a timestamp, source URLs and a coverage report. Review dated coverage against the existing release before promoting any candidate. A new source date may be partial. Changes to CMS, annual filings, Census products, payer categories and release periods require a separate review. The workflow never modifies release pins, site files or Pages. No patient-level data are required.

Add a staged site to compare every published state record with the live rows. The scheduled workflow doesn't do this.

```sh
python -B -m census_explorer.hospital_preview --out ../atlas-preview
python -B -m census_explorer.atlas_refresh --fetch --out review-candidate --site ../atlas-preview
```

This lists each hospital whose name, address, coordinates, certificate, operators, beds or services differ, and saves every site's differences in `state_changes.json`. New hospitals are named too. The regional office is not compared. It stops if a download has fewer rows than the state counts. Correct a change with a new reviewed retrieval of both files, never by editing single records.

### Update the directory from a newer state download

`state_update.py` rebuilds `registry.json` and `certification.json` offline from both state files. `config/state_retrieval.json` pins the files by SHA-256. They are public but too large for Git, so pass their folder:

```sh
python -B -m census_explorer.hospital_preview --state <download> --out ../atlas-preview
node tests/atlas_state_record.cjs ../atlas-preview
```

- The registry rules run unmodified on the new state rows. CMS, county and locality facts come from the published registry, with their original dates.
- The update stops if the list of hospitals changes, or a hospital's name, type, certificate, main site, county or location. The financial and Medicare links rest on those, so they need a review first.
- The state blanks a site's coordinates for a while after it edits the record. Such a site keeps its earlier published point if its ZIP code is unchanged. Its location note says so, and the registry lists these sites under `reports.locations.kept_from_earlier_copy`.
- The records inside `atlas.html` stay byte-identical, because Intelligence pins their hash. The page reads newer identity fields from its state block.

The December 25 update changes 5 of 218 hospitals: Stony Brook University Hospital's address, and certified beds or services at 924, 989, 1047 and 1129. It removes 6 extension sites, adds 3 and changes services at 2. The number of listed extension sites changes at 5 other hospitals. Stony Brook's CMS record no longer matches by street address, because CMS still uses the old one. Its reviewed Medicare link by certificate is unaffected.

### Collect a release candidate

```sh
python -B -m census_explorer.release_candidate --out <new folder> [--state <download>]
```

This writes every file that differs from the live site, with updated digests and manifest. It publishes nothing. Copy the files over a checkout of the live commit to review them. Leave out `--state` to keep the live directory files as they are.

`LIVE` in `release_candidate.py` names the live commit. Move it to the new gh-pages commit after each release. It is separate from the older preview pin in `hospital_preview.py`, which the reviewed filing and Medicare links were checked against.
