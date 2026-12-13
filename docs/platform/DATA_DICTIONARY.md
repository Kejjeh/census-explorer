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
