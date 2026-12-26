# Hospital accounts and cost benchmarks

[Accounts · St. Barnabas](https://kejjeh.github.io/census-explorer/intelligence/#accounts?site=1176) follows one **operating certificate** from gross charges to reported net income. It also shows financial statement differences, a balance sheet and cost comparisons. A site selects its filing. No filing is split between campuses or repeated in a peer group.

## Release boundary

The 2024 NY Institutional Cost Report (ICR) archive contains 165 hospital files, a statewide rollup and two ancillary files. The [warehouse](WAREHOUSE.md) verified 164 hospital filings, of which 127 link to current directory certificates. One archive filing did not enter that verified set and 37 verified filings have no such link. Forty-four of the 127 cover multiple current sites. The linked results describe this cohort only. The later [link review](ENTITY_LINKS.md) found that one of the 127, Mount Sinai Beth Israel (7002002H), covers no current site. It stays in the accounts file and peer comparisons.

Only 96 linked reports use calendar 2024. The others end in June 2024 (24), September 2024 (4), March 2025 (2) or August 2024 (1). Dates come from Exhibit 1. All dollar amounts are nominal. The cohort includes 115 patient service losses, 51 operating losses and 46 net losses. These are three different accounting measures. None establishes insolvency or dependence on any particular payment program.

### Source trail

- [NY DOH archive inventory](../../config/ny_icr_payers.json) and [dictionary inventory](../../config/ny_icr_dictionary.json) supply the 2024 URLs, cache dates, sizes and SHA-256 digests. See the [2024 instructions dated May 27, 2025](https://healthweb-back.health.ny.gov/facilities/hospital/rate_setting/instructions/docs/2025-05-27_2024_icr.pdf), especially printed pp. 31–35 for Exhibits 26 through 30. Cell references below use class code / field. The instructions resolve generic labels in the public dictionary.
- The [CMS inventory](../../config/cms_history_sources.json) and [reviewed digests](../../config/cms_review.json) identify the FY2024 cost report edition. The [CMS history build](CMS_HISTORY.md) supplies the provider report and dates. No web request occurs during calculation, rendering or tests.
- [ETL](../../census_explorer/accounts.py) validates pinned inputs, unique filenames, certificate keys, amounts and the warehouse base columns. The bounded public [accounts summary](../../intelligence/accounts.json) has 127 certificate objects, 106,795 bytes and SHA-256 `99484925e4a34699ec970f9d7edd31e9a16aeae530bcf9591e4293a17c435480`. Never upload archives, unfiltered records or local databases. Review definitions and all counts before changing the release.

## Reconciliation rules

| Exhibit | Source cells | Interpretation and controls |
|---|---|---|
| 1 | 340/300, 340/2000, 343/2000 | Provider number, first and last day of the cost report period. Retain leading zeros in identifiers and restore date padding. |
| 26A | 285/1, 2, 5, 6, 7 | Gross charges less allowances equal net patient revenue. Net patient revenue less operating expenses equals the patient service result. The service margin denominator is net patient revenue. |
| 26A | 37/100, 960, 204, 205 | Patient result plus other revenue equals operating income. Deduct signed 204 once to reach net income. The waterfall displays the **negative** of 204. Operating margin divides operating income by net patient revenue plus other revenue when positive. |
| 26A and 27 | 37/90, 120, 123, 510, 141 | Show reported government grants, gifts, investment income, one unrealized gain/loss line and emergency funding. Subtract these disclosed entries from 37/100 to show the signed remainder. The remainder can include offsets or unspecified items. Line 511 is a separate unrealized investment entry outside this breakdown. Never add Exhibit 27 program lines on top of 90. |
| 28 | 310/120, 140, 190 | Revenue, expenses and the audited statement result as reported in the reconciliation. The instructions identify 190 as excess of revenue and gains over expenses and losses. The app exposes 190 less (120 minus 140), plus 190 less the Exhibit 26A result. We have not obtained separate CPA statements or attributed these differences. |
| 23 | 10/1, 50, 100, 150, 175, 177, 200, 400 | General fund cash, current assets, assets, current liabilities, long-term liabilities, liabilities, total liabilities and fund balances, fund balance. Require current plus long-term liabilities to equal total liabilities. Require assets to equal both 200 and liabilities plus fund balance. Current ratio requires nonnegative current assets and positive current liabilities. |
| 11 and 36 | 40/960, 39/960, 41/960, 42/960, 255/960 | Salary, separately recorded benefits and other expense must add to service costs before adjustments. Salary share uses 42/960 as denominator. Display the difference to 26A expenses. Staffing uses the average full-time equivalent count in Exhibit 36 (instructions, printed p. 50). Avoid interpreting salaries as all workforce costs. |
| 41 and 40 | 54/1, 6, 7 and 402/6, 10, 12 | Combined depreciation, capital purchases, payments to reduce capital debt and the signed sum of reported interest on capital debt. Interest excludes separate credits and lease interest. Different schedules may have different boundaries. These memo items do not establish EBITDA, a cash flow statement or debt service coverage. |
| 26 and 30 | 305/28, 306/28, 307/28, 270/211 | Inpatient and outpatient gross revenue must sum to total gross revenue, which must agree with 285/1. Exhibit 30 counts qualifying inpatient hospital discharges from Exhibit 32. |

Every linked filing satisfies each required identity exactly to the dollar. Absent optional fields remain unavailable. For checks against reported totals only, an omitted component contributes zero. In 55 filings without 37/204 we show a zero net effect only because 960 and 205 agree independently. Benefits are separately listed for 28 filings. The other 99 do not imply benefit-free staffing. Capital fields are incomplete, with 108 depreciation amounts, 108 purchase amounts, 97 principal amounts and 84 interest sums. Twelve current ratios are withheld due to unusual signed balances.

The reconciliation retains 66 differences between Exhibit 28 and Exhibit 26A results and 62 differences between Exhibit 11 costs and Exhibit 26A expense. Reporting and adjustment differences need investigation. Do not reclassify them as support.

### CMS comparison

Require one current directory certificate per CCN and one CCN per certificate, agreement with the filing’s provider number, exactly one FY2024 CMS report, matching fiscal dates, and identical net patient revenue, operating expenses and patient service result. Only then display the CMS income and its difference from 26A. These conservative gates screen out six identity, 24 date and 46 financial basis mismatches. Of 51 eligible comparisons, 44 match exactly and seven differ. Differences include small rounding amounts. A matching financial basis does not independently verify every affiliation or consolidation rule.

## Peer comparisons

Adjusted discharges equal Exhibit 30 discharges multiplied by total gross charges divided by inpatient gross charges. This scales hospital activity for outpatient services using a charge ratio. Charges can vary independently of output, and nonhospital service lines may enter total charges. Expense per adjusted discharge uses 26A expense, salary per adjusted discharge uses Exhibit 11 salaries and staffing intensity uses Exhibit 36 FTEs per 1,000 adjusted discharges. All calculations use unrounded numerators and denominators.

Select other certificates with half to twice the adjusted output, identical fiscal periods or all linked filings. Each measure uses the unweighted median of eligible peers and suppresses the comparator below five observations. Report filing minus median, with differences between percentages in percentage points. These are descriptive comparisons without severity, input-price, ownership or teaching adjustments. Cost differences cannot establish avoidable spending.

As a test anchor, certificate 7000014H reports an $82,733,986 service loss and $100,063,683 other revenue. Both operating and net income are $17,329,697. Its 14,668 discharges become 24,966.1 charge-adjusted discharges. Expense per adjusted discharge is approximately $23,195 against $18,339 among 76 size peers.

## Rebuild and verification

Set `ICR` to the local archive directory with both 2024 ZIPs. Use a new path outside the checkout for the generated file. Use the verified DuckDB warehouse with FY2024 CMS history. The optional environment variables enable independent source and complete release checks.

```sh
python -B -m census_explorer.accounts "$WAREHOUSE" "$ICR" "$AUDIT/accounts.json"
python -B -c "from pathlib import Path; import sys; assert Path(sys.argv[1]).read_bytes() == Path('intelligence/accounts.json').read_bytes()" "$AUDIT/accounts.json"
ATLAS_ACCOUNTS_REPORTS="$ICR/2024-reports.zip" python -B -m unittest tests.test_accounts
ATLAS_BASE_RELEASE="$SITE" ATLAS_OVERLAY="$OVERLAY" node --test tests/js/hospital-intel-accounts.test.js
```

The 2026-12-13 local audit reproduced the file byte-for-byte. All five Python checks passed including independent source arithmetic. Four Node checks passed including all 218 current site links against the reviewed overlay and base release. A second reviewer independently compared 4,191 raw values and all eligible CMS reports. See [release validation](VALIDATION.md) for integration and browser status.

For a rollback, restore the previous application, manifest and all account assets together from the recorded release parent, then rerun the prior checks. For later years, validate every cell against that year’s dictionary and instructions before admitting it. Priorities include audited statement reconciliation detail, an explicit treatment of nonhospital lines, adjusted output sensitivity to charge mix and separate provider-level peer controls.
