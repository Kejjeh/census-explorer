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

## Workspaces and release controls

The route owner in `intelligence/app.js` opens the verified Atlas once. Executive and Research share the in-memory certificate filters in `studio.js`. Hospital and Market tools follow the selected site. Legacy fragments remain available. Scope-specific state stays local to its module. The directory includes many-to-one certificate and provider links. These are intentional.

The [optional manifest](../../intelligence/release.js) accepts known names only, fetches same-origin JSON, refuses redirects and checks a SHA-256 digest before parsing. The files reference the pinned parent release or are bound by the manifest and source checks. Access context is joined by exact county FIPS. Unavailable access and managed-care rates do not disable the core market or filing panels. Dashboard startup needs accounts and the previously verified payer summary. Financing, evidence, rates, geometry and optional service details load on relevant views. NYSDOH origin calls require a user request.

To refresh a candidate, use the [private rebuild](VALIDATION.md) and check that only approved public summaries and browser assets enter the release. Change pack hashes and source metadata together, then update index query versions from LF-normalized SHA-256. Review all changed files before a new commit. Stage against the verified prior Pages data tree and test the workbench before publishing reviewed blobs to the separate Pages tree. The CI workflow never publishes. Its explicit push trigger, test commands and pinned staging parent are in [financial review](../../.github/workflows/financial-review.yml). See the [handoff](HANDOFF.md) for rollback.

## Sustainability extension

The [historical pipeline](HISTORY.md) builds a checked certificate-year panel from the reviewed DuckDB cohort and signed ICR values. The [payer build](MIX.md) ties to that exact history and publishes basis points plus model summaries. The [contract build](CONTRACTS.md) uses matched public price inputs. Browser components verify three additional digest pins in `intelligence/release.js` before use. Audited disclosures have a separate, manually reviewed entity ledger and [FAC replay workflow](DISCLOSURES.md). Navigating by site never assigns a system transaction to a facility.

The [support engine](../../intelligence/support.js) decodes history once, joins grant details, keeps missing exposure separate and runs certificate and portfolio sensitivities in memory. The site-level picker resolves to a certificate for accounting. The selected payer definition is in the route. Local assumptions stay in the active tab. The [results builder](../../tests/support_report.cjs) imports the same production functions. The independent ZIP comparison intentionally reimplements the arithmetic. Deployment replaces the approved Intelligence subtree alone.
