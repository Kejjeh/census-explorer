# Data dictionary

| Entity | Natural key within a release | Field meanings and limits |
|---|---|---|
| Directory | PFI | NY facility identifier, display name, county, location, current certificate and provider links. Preserve the source ID as text. Current links do not establish historical identity. |
| NY ICR | operating certificate × filing year | Net patient service revenue, expense, service result, General Fund assets and liabilities in nominal dollars. One verified filing per key. Do not repeat across campuses. |
| CMS cost report | CCN × reporting period × revision | Medicare provider scope, including multiple sites. Fiscal dates and report status matter. A missing provider is not a zero. |
| SPARCS volume | PFI × discharge year × primary payer | Inpatient stays including repeat stays. All payers is a total, not an additional category to sum. Commercial combines Blue Cross/Blue Shield and private health insurance. |
| Market | ZIP3 origin × PFI destination × year × payer | Use all area stays for area share and all site stays for site reliance, including unlisted destinations or origins. Geography is approximate. |
| Clinical activity | PFI × code family × code × severity where applicable × year | CCSR diagnoses and APR-DRG severity groups are distinct. No implied joint distribution with ZIP or payer. |
| Capacity | reporting facility × observation date × bed category | Distinguish staffed, occupied and certified beds. Do not add overlapping categories or mix dates as simultaneous observations. |
| Forecast | target entity × outcome × origin × horizon × method × release | Include training cutoff, score population, test date, uncertainty method and missing observations. |
| [Payer estimates](PAYERS.md) | certificate × filing year × payer definition | Rounded basis points after payer-specific allowances. Core and expanded definitions are alternatives. |
| [Negotiated amounts](PAYERS.md) | location × effective date × plan × APR-DRG with severity | Integer cents per inpatient case. Do not multiply by unrelated patient counts. |
| Scenario | entity × starting period × parameter set | Distinguish observed inputs, entered assumptions, computed effects and unallocated demand. |

Preserve suppressed, invalid and missing status. The public SPARCS threshold is 11 with complementary masking. Derived outputs must not reconstruct hidden cells. Exact build field names and exclusions belong with the implementing schema.

See [warehouse relations](WAREHOUSE.md), [CMS vintage rules](CMS_HISTORY.md) and the [public source inventory](../../config/cms_history_sources.json). The latter describes availability. Inspect the build manifest for actual ingestion. To list exact field names and types run `SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema='main' ORDER BY table_name, ordinal_position` on the local DuckDB file.

## Derived summaries in Intelligence

The [release manifest](../../intelligence/release.js) binds each optional pack to its SHA-256. Fresh downloads are verified before parsing. UTF-8 files in Git use LF. Null or absent measures remain unavailable unless a specified within-statement reconciliation rule applies.

| File | Grain and units | Documentation |
|---|---|---|
| accounts.json | 2024 NY certificate. Whole USD signed results and balance sheet, FTE, discharges, fiscal dates and eligible CMS comparison | [Accounts](ACCOUNTS.md) |
| funding.json | Certificate and ICR year. Historical signed dollar effects with exhibit-specific fields and scope flags | [Funding](FUNDING.md) |
| directed.json | Seven-digit historical rate code plus service period. Five service units in 2024, three in 2025. Named PFIs for H+H | [Schedule](FUNDING.md) |
| benchmarks.json | Provider and exact MS-DRG group, commercial contract and service code, or ICR certificate. Payment cents and separate realization measures | [Prices](PRICE_BENCHMARKS.md) |
| evidence.json | Review cohorts, calendar tests, event-free estimates, shifts and intervals. Model targets and units differ | [Evidence](EVIDENCE.md) |
| access.json | 2023 county FIPS with 2019–23 five-year ACS pairs of percent and 90% MOE in points | [Markets](MARKETS.md) |

The [payer package](PAYERS.md) uses basis points for its four payer shares. Research CSV exports use fractions and nominal dollars. Operating margin includes other operating revenue in the denominator. Trends across earlier years use service margin only.

## Sustainability release

| Package | Grain and meaning |
|---|---|
| [history.json](HISTORY.md) | One row per linked filing period with fiscal dates, nominal dollars, FTEs, volume and reconciliation flags. The package supplies ordered column names. |
| [quality.json](MIX.md) | Historical narrow, broad, Medicaid, Medicare and available discharge comparisons in basis points with separate detail and regression estimates. |
| [contracts.json](CONTRACTS.md) | Matched facility amounts with plan, service and setting identifiers. Never sum contract rows as revenue. |
| [disclosures.js](DISCLOSURES.md) | Selected audited organization-year disclosures in thousands of dollars with source-specific classifications. |
| [Support CSV](SUSTAINABILITY.md) | One row per linked certificate for the selected year. Shares and uplift fields are fractions. Amounts are nominal USD. Blank stress outputs are untested. Portfolio assumptions exclude the separate single-hospital experiment. |
