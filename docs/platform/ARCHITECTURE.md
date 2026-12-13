# Architecture

One source repository, an isolated analytical build and static browser tools. The default Python build stays dependency-free. Additional libraries belong to an explicit, pinned analytics environment. Never require a database connection in a public browser.

1. Retain original sources outside Git. For each artifact keep provenance, retrieval ID or time, URL, source year, revision, row count and SHA-256 where available. A revision is a new input. Keep the previous copy.
2. Validate bytes and schemas before normalization. Use string identifiers and unit-aware numeric fields. Check uniqueness, missing values, source flags, join cardinality and coverage. Store historical crosswalks only where a defensible validity period exists.
3. Materialize typed DuckDB tables and Parquet in a fresh build directory. Keep site, certificate and provider observations separate. Compare native SQL results to an independent source calculation.
4. Build analysis views with explicit denominators. Store assumptions, training windows, errors, missingness and eligibility with any modeled output. Keep research results outside the public release unless specifically cleared.
5. Reuse reviewed same-origin Atlas tables for browser analyses. Interactive controls can request public grouped data explicitly. Keep heavy work off the first render. Support keyboard, mobile, print and filter links.
6. Release code through a tested review branch. Test against a local mirror. Verify the live parent SHA and changed-file allowlist before any additive release. Preserve unrelated Pages files. Never run a full Census rebuild as an Atlas shortcut.

An interrupted build must leave the previous reviewed output usable. A new contributor can reproduce tests with the commands in [Validation](VALIDATION.md).

## Phases 10–19

Keep the verified legacy input layer. Read original archives locally or during explicit public-source review. Use Python to join and reconcile the warehouse by year and reporting unit. Ship small, versioned public summaries only after checks. Keep heavy tools outside browser startup. Use same-origin modules under `intelligence/` with the existing site selector and hash routes. Bind all displayed selections to explicit identifiers. Keep optional experiments and saved groups local. Financial, geographic, projection and evidence modules must degrade independently when data is absent. Never assume that a one-to-many directory link represents separate filings. Recompute derived outputs from the pinned releases. Protect Pages with an allowlist, matched parent and reviewed diff.
