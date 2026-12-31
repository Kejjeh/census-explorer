# Roadmap and checkpoints

| Phase | Deliverable | Acceptance criterion | Checkpoint on 2026-12-13 |
|---|---|---|---|
| 0 | Baseline and handoff | Compare source and deployment refs, inventory available data, identify release risks | Reviewed |
| 1 | [Warehouse](WAREHOUSE.md) | Verified DuckDB build, Parquet round trip, key and total checks | Passed for 12 tables including CMS |
| 2 | [History](CMS_HISTORY.md) | Extend finance, provider, utilization and service data with dates and provenance | Verified New York ICR 2010–24, SPARCS discharges 2009–24 and all 14 CMS years, 2011–24 |
| 3 | [Data quality](VALIDATION.md) | Reject invalid inputs, count exclusions, reproduce independent benchmark | Passed on reviewed inputs |
| 4 | [Vulnerability and anomalies](MODELS.md) | Distinguish measured pressures, unusual movements and probabilities | Reproduced. Negative service margin estimates remain experimental |
| 5 | [Market intelligence](MARKETS.md) | Area denominators, pair coverage, competitor overlap, concentration and maps | Implemented. Paired comparisons require successful public queries |
| 6 | [Forecast uncertainty](MODELS.md) | Compare one to three year horizons with earlier-year-only calibration and coverage | Reproduced. Historical coverage below nominal, keep caveats visible |
| 7 | [Scenarios](SCENARIOS.md) | Balance financial changes and capacity allocation, report sensitivity and unmet demand | Passed arithmetic, reproducibility and capacity tests |
| 8 | [Interface and briefing](BRIEF.md) | Linked hospital view, sources, printable and portable outputs, small-screen checks | Eight views, editable Office packages, print view. See validation for browser checks |
| 9 | [Independent audit](VALIDATION.md) | Reconcile release data, test UI, check CI, document limits and rollback | Separate Pages path only. Retain legacy pages and draft status |

Order of dependency is data, validation, analytics, integration and release. Parallel review can start once inputs and interfaces are documented. Mark external data gaps explicitly. Do not substitute demonstrations for validated features.

## Financial intelligence release · 2026-12-13

The owner authorizes open-source tools, parallel work, public input acquisition, and validated derived public hospital summaries and charts. Exclude raw files, databases, private or employer material, and patient records. Use no paid services. This release expands the Intelligence application without disturbing the Atlas or model routes. The items below are targets with acceptance criteria, not completed results.

| Phase | Intended deliverable | Evidence required |
|---|---|---|
| 10 | Reconcile patient service income through other revenue, expenses, operating result, nonoperating items and net income. Show a waterfall, balance sheet and cross-source checks. | Each filing balances to signed source totals or shows the difference. Match fiscal dates, scope and identity before comparing CMS. |
| 11 | Public DSH, ICR pools, directed payments, VAP, grants and transformation funding ledger. Model recurring exposure separately from capital. | Source, entity, period, classification and accounting position on each included amount. No double counting. Clearly mark unavailable programs. |
| 12 | Expand statewide rate coverage, payer-specific benchmarks, regional percentiles, commercial to Medicare ratios, price dispersion, standard baskets and concentration context. | Require equivalent product, setting, code, method, unit, time and comparator. Report coverage. Suppress invalid ratios. |
| 13 | Analyze workforce costs, cost composition, scale, adjusted output and peer differences. | Trace numerators and denominators. Separate campuses, certificates and payers. Show residuals and peer counts. |
| 14 | Test panel regressions, time to deterioration, partial pooling, tree explanations, change points, calibration, conformal ranges and ensembles. | Time-ordered tests against naive baselines on common samples, event counts, calibration, empirical coverage, uncertainty and reproducible seeds. Leave weak candidates in research. |
| 15 | Animate market shares. Compare competition, ZIP changes, closure diversion, access burdens, travel, capacity and demographic vulnerability. | Respect suppression, site identity and geography vintage. Reconcile displaced demand including unmet stays. Distinguish straight-line distance from route time and hypothetical flows from observations. |
| 16 | Five-year projection with rate, payer mix, cost, labor, utilization, service, funding, debt, cash and capital assumptions. Goal seek and conditional distributions. | Reconcile every annual ledger, neutral run, adverse scenarios, boundary and infeasible targets. Show assumptions and avoid false cash estimates. |
| 17 | Executive, hospital, market and research workspaces. Search, saved groups, watchlists, linked exploration, scatterplots, trend controls, drill-down, source status and exports. | Check keyboard, mobile, empty states, navigation, storage fallback, date and scope labels, downloads and previous routes. |
| 18 | Deterministic research questions, comparative tables, charts, transparent narratives and portable reporting. | Reproduce results directly from filtered rows, state coverage and limitations, reject unsupported queries and keep private selections local. |
| 19 | Independent recalculation, automated release audit, performance review, controlled publication and handoff. | Record branch parents, exact commands, checks and failures, changed-path review, live smoke test and rollback. |

Research additional worksheets, audited statements, IRS 990, supplemental disclosures, hospital and insurer transparency, ACS, claims, ownership, quality and bonds. Promote each only with provenance, valid matching and tested transformations. Maintain a gap list by phase. A successful software release alone does not establish complete data or prospective model validity.

## Acceptance register · release of 13 December 2026

Read the [validation log](VALIDATION.md) for exact checks. A released feature has passed the stated gates within the indicated population. No publication substitutes for data outside that population.

| Phase | Reviewed output | Open work |
|---|---|---|
| 10 | [Accounts](ACCOUNTS.md) balances all 127 reviewed 2024 filings. 126 link to a current site since the [link review](ENTITY_LINKS.md). 51 exact-scope CMS comparisons, 44 agreements and seven differences. | Resolve cross-statement differences with audited notes. Extend Exhibit 26A through prior years with versioned dictionaries. |
| 11 | [Funding](FUNDING.md) covers 1,883 filing-years, 112 repeated-pool exercises and 13 project announcements. Historical MMC per-unit schedules tracked separately. | Actual directed receipts, the full DSH payment ledger, capital disbursements and contractual settlements remain unverified. Do not sum announcements. |
| 12 | [Prices](PRICE_BENCHMARKS.md) compares 1,241 Medicare provider groups, 660 NYC rates, 132 additional commercial case rates and 60 eligible Medicare-linked proxy ratios. Corrected the Cigna unit error. | Statewide commercial contract coverage, independent insurer corroboration and same-period realized payment ratios remain incomplete. |
| 13 | [Workforce and costs](ACCOUNTS.md) includes charge-adjusted output, service composition, staffing, capital and conditional peer comparisons. | Establish severity, wage, teaching and provider-scope adjustments before interpreting efficiency. |
| 14 | [Evidence](EVIDENCE.md) covers fixed effects, time to deterioration, probability models and blends, partial pooling, tree explanations, shifts and forecast coverage. | No new promoted score. Undercoverage and weak differentiation require a frozen prospective evaluation. Event-free survival measures margin deterioration only. |
| 15 | [Markets](MARKETS.md) has fixed-ZIP playback and peer shares, capacity-constrained diversion and 62-county contexts. Reconciled 198 eligible site exercises. | Twenty ineligible sites, suppressed origins and no route times. Validate travel networks and service-specific capacity before extending location decisions. |
| 16 | [Five-year planning](PROJECTION.md) adds a reconciled ledger, rate search, assumed shocks, cash and debt sensitivities. | Conditional projections, no independently established liquidity forecasts. Restriction status, timing and financing commitments need direct evidence. |
| 17 | [Executive and research](STUDIO.md) with linked site navigation, browser lists and groups, filters, historical bars, chart and file exports. | Keyboard and Chromium coverage only. Cross-browser assistive technology and field performance need wider tests. |
| 18 | [Research studio](STUDIO.md) ranks measures by county, period and direction, calculates local narratives and exports. | Supports bounded questions only. Cohort selection and period must be read with the answer. |
| 19 | [Release audit](VALIDATION.md) combines 13 base checks, 12 additional offline steps, independent re-extractions, CI and staged browser checks. | The original NYC bulk price files were not downloaded again. Keep track of rate publications, claim coverage, year-specific sources and release changes. |

Priority for further research is historical operating and nonoperating components, program-level remittance reconciliation and truly comparable institutional rate baskets. Add a dated ownership crosswalk before extending historical inference. Audited financial notes, IRS Form 990 and bond disclosures need entity-specific links, permissible retrieval and evidence of matching scope. Do not silently join hospital, system and obligated-group accounts.

## Sustainability and payer evidence · phases 20–27 · 2026-12-13

The [pre-implementation plan and acceptance criteria](SUSTAINABILITY.md) govern this extension. [Results by filing](SUPPORT_RESULTS.md) and [production handoff](HANDOFF.md) record the scope actually delivered.

| Phase | Delivered | Outstanding |
|---|---|---|
| 20 | Consistent broad and narrow revenue estimates across research, pricing, scenarios and exports | The mixed managed-care share needs a product-level breakdown. |
| 21 | [Quality, revenue and discharge comparisons and operating panel](MIX.md) | Service and payer volume, costs and realized prices are incomplete. |
| 22 | [Fifteen vintages of reconciled accounts](HISTORY.md) | Partial years, reporting boundaries and balance flags limit comparisons. |
| 23 | [Seven reports for five organizations](DISCLOSURES.md) with selected receipts, advances, recognized funding and scope | A statewide settlement ledger and complete crosswalk remain open. |
| 24 | [Expanded inpatient and outpatient prices](CONTRACTS.md) plus a contribution calculator | Three campuses in this expansion share a system. Other markets need matched contracts. |
| 25 | Annual operating bridges, historical stress tests, cash and capital sensitivity | The price and mix effects within yield cannot be uniquely separated. |
| 26 | [Operating gaps and budget scenarios](SUPPORT_RESULTS.md), including combined levers | Long-term appropriations and provider independence require additional evidence. |
| 27 | [Independent checks and release review](VALIDATION.md) | Continue revalidation with each new release. |
