# Roadmap and checkpoints

| Phase | Deliverable | Acceptance criterion | Starting state |
|---|---|---|---|
| 0 | Baseline and handoff | Compare source and deployment refs, inventory available data, identify release risks | Reviewed |
| 1 | Warehouse | Verified DuckDB build, Parquet round trip, key and total checks | Passed for base release |
| 2 | History | Extend finance, provider, utilization and service data with dates and provenance | Planned |
| 3 | Data quality | Reject invalid inputs, count exclusions, reproduce independent benchmark | Base release passed |
| 4 | Vulnerability and anomalies | Distinguish observed pressures, unusual movements and validated probabilities | Planned |
| 5 | Market intelligence | Area denominators, pair coverage, competitor overlap, concentration and maps | Planned |
| 6 | Forecast uncertainty | Compare one to three year horizons with earlier-year-only calibration and coverage | Planned |
| 7 | Scenarios | Balance financial changes and capacity allocation, report sensitivity and unmet demand | Planned |
| 8 | Interface and briefing | Linked hospital view, sources, printable and portable outputs, small-screen checks | Planned |
| 9 | Independent audit | Reconcile release data, test UI, check CI, document limits and rollback | Planned |

Order of dependency is data, validation, analytics, integration and release. Parallel review can start once inputs and interfaces are documented. Mark external data gaps explicitly. Do not substitute demonstrations for validated features.
