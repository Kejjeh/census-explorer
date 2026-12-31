# Historical operating accounts · 2010–2024

The [historical summary](../../intelligence/history.json) adds 15 annual reporting vintages to [Accounts](ACCOUNTS.md). These records support the [sustainability analysis](SUSTAINABILITY.md) and payer comparisons. Each observation represents one operating certificate and filing year. A single statement can cover several campuses. Dollars are nominal and preserve reported signs.

## Coverage and inference

The [verified warehouse](WAREHOUSE.md) links 1,883 annual statements to 127 present-day certificates. Of these, 124 have all 15 filings, two have 11 and one has a single filing. Only 106 have all 15 filings of standard length. Coverage excludes past operators without a current link. Even a continuing certificate can change through acquisitions, affiliations or consolidation. These records cannot establish the experience of every New York hospital or each campus.

Use the inclusive dates, because a report year need not correspond to a calendar year. The panel has 1,863 periods of 365 or 366 days. The other 20 range from 181 to 421 days. Keep those records visible, exclude them from full-year comparisons and require contiguous dates for annual changes. The operating margin requires positive net patient revenue plus other revenue. Two 2015 records fail that denominator check, 7001009H and 7002050H.

## Sources and reproducibility

The [builder](../../census_explorer/annual_accounts.py) reads the 15 NY Department of Health audited Institutional Cost Report archives and their 15 dictionaries, using [report pins](../../config/ny_icr_payers.json) and [dictionary pins](../../config/ny_icr_dictionary.json). Both inventories record URLs, retrieval dates, lengths and SHA-256 hashes. See the [2019 instructions](https://healthweb-back.health.ny.gov/facilities/hospital/rate_setting/instructions/docs/2020-06-11_2019_icr.pdf) and [2024 instructions](https://healthweb-back.health.ny.gov/facilities/hospital/rate_setting/instructions/docs/2025-05-27_2024_icr.pdf) for exhibit definitions. Recheck field definitions before adding an edition.

The release identifier is `hospitals-20261212T234725+0000`. Version 1 stores rows in ascending reporting year under `history[certificate]`. Decode with the ordered `columns` header. Read the current-release warehouse for membership and compare gross charges, net patient revenue, expenses, patient result, total assets and liabilities before accepting a source row. Preserve the full certificate including its suffix in joins. Require exact matches to the seven-digit source stem and vintage in the audited CSV filename. Reject duplicate source members and repeated selected cells.

## Field map and reconciliation

Source cell addresses use class code / field. Sparse components may contribute zero to reconciling a disclosed total. An absent separate amount remains null in the public summary.

| Exhibit | Public fields and source cells | Checks and interpretation |
| --- | --- | --- |
| 1 | `start`, `end` from 690/7 and 691/7 in 2010, then 340/2000 and 343/2000 | Inclusive fiscal dates in ISO format. `year` is the filing vintage. |
| 26A | `gross`, `net`, `expense` from 285/1, 5, 6 | Subtract 285/2 from gross charges to reach net patient revenue. Subtract expense to reach patient result 285/7. |
| 26A | `other`, `operating`, `income` from 37/100, 960, 205 | Add reported other revenue to patient result for operating income. Subtract signed 37/204 once for net income. All 1,883 statements reconcile to the dollar. |
| 26A and 27 | `phe` from 37/141 from 2020 onward, 364 reports | Public health emergency funding is within other revenue. Five amounts are negative. See [Funding](FUNDING.md) for the grants subtotal, signed program details and Exhibit 46 effects joined by certificate and year. |
| 28 | `afsRevenue`, `afsExpense`, `afsResult` from 310/120, 140, 190 | These are audited-statement amounts transcribed on the ICR reconciliation. Line 190 includes gains and losses. It differs from 120 less 140 in 1,485 filings and from 26A net income in 1,047. Separate audited statements and notes are needed to explain those gaps. |
| 11 and 36 | `salaries`, `fringe`, `serviceCost`, `fte` from 40/960, 39/960, 42/960, 255/960 | Salaries plus separately identified benefits plus 41/960 equal service costs before adjustments. Benefits lack a separate entry in 1,517 filings. Total expense differs from service costs in 507. Keep the signed difference in the expense bridge. FTEs are average full-time equivalents. |
| 26, 30 and 32 | `ipGross` from 305/28 and `discharges` as below | Inpatient and outpatient (306/28) gross revenues must sum to 307/28 and agree with 285/1. Adjusted volume equals discharges times gross divided by inpatient gross. Charge mix can change independently of volume. |
| 23 | `cash`, `currentAssets`, `currentLiabilities`, `longTerm` from 10/1, 50, 150, 175 | Current plus long-term liabilities must equal total liabilities 177. Adding fund balance 400 must yield 200. `balanceGap` is assets 100 less 200. Withhold all four measures for five discrepant balance sheets. Require nonnegative current assets and positive current liabilities for a current ratio. Long-term liabilities can include obligations beyond debt. |
| 41 and 40 | `depreciation`, `capex`, `capitalPrincipal` from 54/1, 6, 7 and `capitalInterest` from 402/6, 10, 12 | Capital purchases must equal 54/2 through 5 combined. Principal is reported capital debt reduction. Sum signed capital interest lines when at least one is reported. Lease interest and separate credits are outside this sum. |

Capital schedules are incomplete. Missing entries total 285 for depreciation, 289 for capital purchases, 408 for principal and 433 for interest. Four principal values and 34 interest sums are negative. Retain these signed amounts for review. Never add them mechanically to operating expense or infer free cash flow, unrestricted liquidity, scheduled debt service, debt coverage or the required capital budget from these fields.

### Discharges and historical continuity

Use the Exhibit 30 hospital total 270/211 from 2019. Reconstruct 2010–18 from the discharge totals on Exhibit 32 field 11 for classes 4320, 4321, 4330, 4354, 4362, 4390, 4440, 4450, 4460, 4470, 4490, 4497, 4501, 4504 and 4506. These include newborn activity. For later years, compare the same reconstruction with the reported total, adding 4471 in 2023 and 4372 in 2024 as those classes appear. `dischargeGap` records reconstruction less reported total, or null before 2019. Four differences require withholding the volume split for affected comparisons. Certificate 2950001H differs by 515 in 2019. Certificate 4324000H differs by 172 in 2019, 171 in 2020 and 49 in 2021. Earlier estimates lack this independent total.

### Grants and other operating revenue

The two flags check whether the reported subtotals match their detailed lines exactly. Use only the relevant dictionary vintage when interpreting a program. These checks do not independently verify cash receipts, recurrence or entitlement.

- `grantMismatch` checks 37/90 against 70–80, 184, 187, 190, 193, 196, 199, 208, 211, 214, 293, 296 and 299 in class 37. Only 3402000H in 2017 fails.
- `otherMismatch` checks 37/100 against 1–21, 50, 51, 90, 120–123, 131–141, 150–159 and 510 in class 37. Twelve filings in 2020–21 fail.

Retain reported operating totals and exclude unreconciled details from support-removal scenarios. A subtotal and its components describe overlapping dollars. Count each dollar only once.

## Rebuild and independent checks

Use the existing [offline verification procedure](VALIDATION.md) for the full release. To repeat this module separately, set `WAREHOUSE` to the verified DuckDB file, `ICR` to the local archive directory and `AUDIT` to an external directory with a fresh output filename. Archive-free tests run in default CI. The source audit requires the local ZIPs.

```sh
python -B -m census_explorer.annual_accounts "$WAREHOUSE" "$ICR" "$AUDIT/history.json"
python -B -c "from pathlib import Path; import sys; assert Path(sys.argv[1]).read_bytes() == Path('intelligence/history.json').read_bytes().replace(b'\r\n', b'\n')" "$AUDIT/history.json"
ATLAS_ANNUAL_ICR="$ICR" python -B -m unittest tests.test_annual_accounts
```

On 2026-12-13 two builds produced 486,255 bytes with SHA-256 `0c0ce85c6072639fce2b48e26b4390e4500661a3c8a632df394cbc9eca4fb09e`. All four [checks](../../tests/test_annual_accounts.py) passed locally with source access. All 26 overlapping fields matched the existing 2024 account file for all 127 certificates. A separate reviewer verified all 58,373 historical cells against the archived filings. Restore the prior reviewed application, manifest and linked summaries together for rollback. Keep archives, unrounded working data and the database outside source control.
