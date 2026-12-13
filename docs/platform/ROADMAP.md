# Roadmap and checkpoints

| Phase | Deliverable | Acceptance criterion | Checkpoint on 2026-12-13 |
|---|---|---|---|
| 0 | Baseline and handoff | Compare source and deployment refs, inventory available data, identify release risks | Reviewed |
| 1 | [Warehouse](WAREHOUSE.md) | Verified DuckDB build, Parquet round trip, key and total checks | Passed for 12 tables including CMS |
| 2 | [History](CMS_HISTORY.md) | Extend finance, provider, utilization and service data with dates and provenance | Partial. New York ICR 2010–24, discharges 2009–24 and CMS 2024 verified. CMS 2011–23 awaits raw files and review |
| 3 | [Data quality](VALIDATION.md) | Reject invalid inputs, count exclusions, reproduce independent benchmark | Passed on reviewed inputs |
| 4 | [Vulnerability and anomalies](MODELS.md) | Distinguish measured pressures, unusual movements and probabilities | Reproduced. Negative service margin estimates remain experimental |
| 5 | [Market intelligence](MARKETS.md) | Area denominators, pair coverage, competitor overlap, concentration and maps | Implemented. Paired comparisons require successful public queries |
| 6 | [Forecast uncertainty](MODELS.md) | Compare one to three year horizons with earlier-year-only calibration and coverage | Reproduced. Historical coverage below nominal, keep caveats visible |
| 7 | [Scenarios](SCENARIOS.md) | Balance financial changes and capacity allocation, report sensitivity and unmet demand | Passed arithmetic, reproducibility and capacity tests |
| 8 | [Interface and briefing](BRIEF.md) | Linked hospital view, sources, printable and portable outputs, small-screen checks | Eight views, editable Office packages, print view. See validation for browser checks |
| 9 | [Independent audit](VALIDATION.md) | Reconcile release data, test UI, check CI, document limits and rollback | Separate Pages path only. Retain legacy pages and draft status |

Order of dependency is data, validation, analytics, integration and release. Parallel review can start once inputs and interfaces are documented. Mark external data gaps explicitly. Do not substitute demonstrations for validated features.
