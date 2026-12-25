# Statewide financial sustainability review

Pre-implementation checkpoint · December 2026. Extend the [pilot](LEDGER.md) without changing production. Screen every available filing, including entities outside the current directory. Keep observed safety-net schedules, verified VAP/VAPAP recognition and analytical distress indicators distinct. Do not designate an official eligibility roster.

1. Check all 2024 New York ICR members against prior controls, add recent history and report every exclusion. Retain dates and reconcile to published source hashes. Attach schedules by exact certificate only. No campus allocations.
2. Project five annual periods using separate reimbursement, operating cost, grant, reserve, principal and capital assumptions. Show operating and cash gaps separately. Keep consolidated debt and certificate data separate. Require explicit fallback assumptions or withhold outputs.
3. Compare multiple cases, backtest the operating assumptions, verify model identities and missingness independently. Provide a searchable review page and exports. No award recommendation or automatic publication. No raw archives or databases in Git.

## Statewide review build

[Standalone page](../../intelligence/five-year.html) · [Scenario comparison](evidence/five_year_comparison.csv) · [Historical accounts](evidence/statewide_accounts.csv) · [Directory](evidence/outlook_directory.csv) · [Issuer schedules](evidence/issuer_cash.csv)

Download the HTML and open it locally. The page embeds reviewed inputs and the model. The filing view starts on the broad watchlist. Choose All filings for the figures below. The CSV uses USD, the page uses USD millions. Treat seven-digit codes as text. Production and the existing pilot are unchanged.

### Who enters the review?

The [NY 2024 ICR archive](https://health.data.ny.gov/Health/Hospital-Cost-Report-Audited-Data-2024/whw3-ek2d) is the common observed base. This is a historical filer universe. The [VAPAP program](https://www.health.ny.gov/facilities/hospital/vapap/) has separate eligibility conditions. The 118 watchlist filings are an analytical screen. They do not establish an official statewide roster or any hospital’s current status.

* Screen all 165 hospital members. 164 support a full annual model. Rockefeller University Hospital 7002031 lacks net patient revenue, inpatient gross and discharges for 2024. Its incomplete 2022 and 2023 filings also stay out. Preserve all 494 usable filing-years across 2022–24. Three short periods appear in history but cannot count as repeated loss years. Five prior balance discrepancies have quarantined balance fields.
* The 164 base reports end in December 2024 (130), June 2024 (24), September 2024 (6), August 2024 (2) and March 2025 (2). All have 365 or 366 days. Match historical filings by seven-digit reporting code. Boundaries and ownership can change over time.
* The prior warehouse supplies 163 usable filings plus Rockefeller. [Archived hospital names and audited controls](https://github.com/Kejjeh/census-explorer/actions/runs/49187199542) recover Wyoming County Community Hospital 6027000 with a verified $601,201 operating gain. The current directory uses 6027700C. Do not force this link. Its full filing certificate is left blank.
* There are 127 exact certificate links, 18 numeric matches with changed suffixes and 19 without an exact or numeric directory link. Keep the last two groups in the financial universe without assigning sites. The Atlas directory release hospitals-20261212T234725+0000 has 218 sites across 149 certificates, including 22 certificates without an exact usable match. Even an exact match cannot establish stable boundaries. The 7002002 filing names Mount Sinai Beth Israel while the current directory puts Mount Sinai Brooklyn and the Behavioral Health Center on that certificate. Brooklyn files separately as 7001041. Since the [link review](ENTITY_LINKS.md), the page lists only directory sites that the filing actually covers and names the withheld ones, here and for six other 2024 filings. Reconcile transfers, closures and succession before projecting a current service footprint. Do not add ward or campus estimates to filing totals.
* 99 have at least one financial signal. The overlapping flags are 66 operating losses, 83 with at least two losses in three archive years and 55 with nonnegative current assets below positive current liabilities. Twelve ratios are unavailable. These screens are deliberately broad, unweighted and descriptive.
* Add 19 further filings through program evidence alone. In total 39 have positive verified VAP plus VAPAP and all 19 distinct codes in the April 2026 [inpatient schedule](evidence/ny_mmc_addons.csv) appear. Use rate00 presence once per code across units. Unit prices do not identify cash, eligibility or DPT revenue. A missing targeted grant stays unknown and receives no shock.

### Inputs and model

[Archive pins](../../config/ny_icr_payers.json), [dictionary pins](../../config/ny_icr_dictionary.json), [ICR extraction](../../census_explorer/statewide.py) and [definitions](ACCOUNTS.md). Annual account checks include patient, operating and net income identities and a balance check. Targeted grants use 37/193 and 37/196, with program splits and grant and other-revenue subtotals checked. The verified positive sum is $205,517,343 across 39 reports. A singleton disclosed amount can enter even if its sibling is absent. Avoid adding parent grants or subtracting DPT. Other targeted funds may be embedded in patient revenue. The [audited pilot](LEDGER.md) has its own definitions and scopes.

In the [model](../../census_explorer/five_year.js), annual net patient revenue equals base net multiplied by (1 + reimbursement growth) raised to the number of fiscal years elapsed since the base report ends. A report ending in 2024 reaches the fiscal year ending 2026 after 2 years and 2030 after 6. A report ending in March 2025 reaches them after 1 and 5. This elapsed-year timing is the default since the [timing revision](#growth-timing-revision). The original flat-bridge method, exponents 1 through 5 for every filing, remains selectable. This represents uniform realized yield at fixed volume and mix. Expense compounds similarly. Other revenue stays nominally flat, including aid, minus the selected fraction of the disclosed base targeted line in each year. Neither a cumulative percentage cut nor an assumption that DPT disappears is applied. Operating gap is max(0, expenses less revenue) for each filing and year. No surplus transfers, discounting or inflation adjustment. Uplift divides this gap by modeled net patient revenue.

Cash paths require nonnegative observed cash, depreciation, purchases and principal. 120 qualify. The other 44 lack principal, including 27 also lacking depreciation and purchases. A 2024 fiscal end receives one carry year into 2025 at observed capex and principal, with any deficit carried forward. Under elapsed timing, the carry year includes one year of reimbursement and expense growth. Under the original bridge it is flat. In both, the targeted withdrawal and capital spending share start in fiscal 2026. March 2025 needs none. These are years ending 2026–30, not calendar periods or observed 2025 results. No retrospective allocation is included outside the five model years.

Cash movement approximates operating result plus base depreciation less scaled historical purchases and repeated historical principal. Interest remains embedded to the extent expensed. The cash proxy omits nonoperating items, working capital, grant timing, refinancing and changes in receivables. The year-end injection tops up carried cash to the selected reserve in days of modeled expenses divided by 365. The no-new-cash column omits all such injections. Cash can be restricted and capex can be externally funded. Neither purchases nor historical principal is a verified future requirement. **Never add operating and liquidity gaps.** A sustainable public contribution remains unidentified.

### Results and sensitivity

All 164 filings, with the final column limited to the 120 complete paths. Assumptions are stress tests without probabilities. The default 30-day reserve and 100% purchases are editable.

Elapsed-year timing (default). Flat and withdrawal cases do not depend on timing.

| Annual net yield / expense change | 2030 operating losses | Five-year operating gap | Five-year cash injection |
|---|---:|---:|---:|
| Flat | 66 | $9.164B | $15.107B |
| Flat, remove targeted lines | 72 | $9.948B | $15.924B |
| +2% / +4% | 148 | $50.409B | $54.413B |
| +4% / +2% | 19 | $4.032B | $9.314B |
| +2% / +4%, original flat bridge | 145 | $36.830B | $39.791B |
| +4% / +2%, original flat bridge | 26 | $4.917B | $10.891B |

Full targeted withdrawal moves Arnot Ogden, Bertrand Chaffee, Brooks-TLC, Canton-Potsdam, Rome Memorial and St James from coverage into loss. The incremental annual gap is $156,821,389. The other $48,695,954 of the removed amount reduces existing surpluses without creating a gap. In recovery 18 of the 19 remaining loss filings have prior repeated losses, but only 12 have an exact directory link. Under the original bridge the figures were 25 of 26, and 17. These results prioritize entity review. They are not a budget request or a ranking of individual campuses.

One-year backtest of the flat operating assumption requires adjacent complete dates and the same full certificate. For 2023, 111/162 loss classifications were correct, 18 actual losses were missed and median absolute error was $12,965,911.50. For 2024 the same metrics were 123/160, 8 and $14,391,977.50. No calibration claim for five-year outcomes, hypothetical interventions or cash paths follows. Independent DuckDB calculations replicated the base loss total and withdrawal and recovery counts. The Python test checks the JavaScript cash path using the maximum cumulative reserve deficit, separate from the annual injection algorithm.

### Growth timing revision

Review checkpoint · 2026-12-15. This is a methodology revision, not a data correction. [Owner's decision](DECISIONS.md) · 2026-12-25: elapsed-year timing is the final default, and the original bridge stays selectable.

The original method held 2025 flat and applied growth exponents 1 through 5 to the fiscal years ending 2026 through 2030. A filing that ended in 2024 therefore reached fiscal 2026 with one year of growth, although two fiscal years had passed. The default counts the elapsed fiscal years from each actual report end: 162 filings end in 2024 (2 to 6 years) and 2 end in March 2025 (1 to 5 years). Choose the method with the page's *Growth timing* control or with `timing:'bridge'|'elapsed'` in `FiveYear.model`. The comparison CSV keeps the original bridge results in `pressure_bridge_*` and `recovery_bridge_*` columns.

[five_year_timing_impact.csv](evidence/five_year_timing_impact.csv) lists every filing before and after, for both growth cases. Flat and withdrawal results are identical under both methods. Under +2% / +4%, the 2030 losses rise from 145 to 148: Huntington, Mount St Mary's and Samaritan turn to losses. Under +4% / +2%, the losses fall from 26 to 19: Good Samaritan of Suffern, Mercy, Mount Sinai Brooklyn, Nathan Littauer, Our Lady of Lourdes, Richmond University and St Joseph turn to surpluses. The largest changes in the five-year gap under pressure are NewYork-Presbyterian ($1.378B to $2.365B), Memorial ($1.058B to $1.803B) and Montefiore ($1.089B to $1.809B). Rebuild the table with `node census_explorer/five_year_impact.cjs`. It reads the earlier engine from commit 3d0b4c8.

The per-hospital Intelligence projection ([PROJECTION.md](PROJECTION.md)) labels 2025–29 as the successive reporting cycles after ICR 2024. It already starts growth one cycle after the base and is not changed.

### Separate consolidated maturity review

13 December 2025 audit groups have 63 separately reported annual principal values. Each row references an [audit index](evidence/audit_index.csv) FAC suffix and PDF pages. Multiply reported columns by unit to obtain USD. Do not attach an issuer’s schedule to certificate cash. Repeat 2025 operating cash flow, scale historical purchases and deduct the specified schedule against reported cash, using a zero reserve. No additional reimbursement or grant changes apply here. Jamaica's later bucket includes 2030. Brooklyn Health shows no separate 2030 figure. Kaleida capital purchases could not be verified. Ten paths reach 2030. Episcopal cash was read by OCR. Schedule definitions vary including finance leases, omitted unsecured loans, tax credit debt and pension liabilities. See [other pilot obligations](evidence/pilot_obligations.csv). Use the issuer source links for all decisions.

### Rebuild and handoff

Use Python 3.11+, Node 24 and the existing DuckDB environment for warehouse reconciliation. The committed panel and audit summaries suffice for offline use. For refreshed inputs the Statewide filing review workflow retrieves pinned ZIPs and audit PDFs to temporary storage and emits selected financial fields. Audit extraction uses Poppler and Tesseract. The optional 2025 job covers FAC disclosures, not an ICR archive. Recheck transcription, maturity columns, subsequent events, and cash restrictions manually. Do not publish raw files or databases.

```
python -B -m census_explorer.five_year
node census_explorer/outlook_export.cjs
python -B -m unittest tests.test_statewide tests.test_ledger tests.test_five_year tests.test_intelligence
python -B -m unittest discover -s tests -t .
```

For a full source rebuild use the prior verified warehouse and separate plain UTF-8 STATE logs from each annual job. Preserve leading zeros and reject changed coverage. The export command prints the comparison CSV to standard output in UTF-8. Review changes before replacing the snapshot.

```
python -B -m census_explorer.five_year --warehouse ../warehouse/atlas.duckdb --captures ../2022.log ../2023.log ../2024.log
```

The [browser run](https://github.com/Kejjeh/census-explorer/actions/runs/49187839009) exercises all filing presets, empty search, 13 audit groups and both CSV downloads on mobile and desktop. Roll back the standalone changes on the review branch without a production migration. Next priorities are refreshed reporting units, provider-plan remittances, debt schedules, restricted balances and financed capital plans. Preserve existing [settlement request](SETTLEMENT_REQUEST.md) controls.
