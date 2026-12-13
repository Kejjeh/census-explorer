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
