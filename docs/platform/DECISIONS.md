# Decision log

## 2026-12-13 · baseline

- Keep development on review/atlas-workbench. It is attached to draft PR 8. Leave main and gh-pages independent. Never assume the reviewed release and the newest source build are identical.
- Use a local analytical warehouse. DuckDB and Parquet are approved for optional warehouse use. Existing core tests and offline dashboard generation remain independent. No paid infrastructure or server is required.
- Start from the reviewed December hospital release with its digest inventory. Source dates differ. Preserve release identity and time scope rather than inferring a common observation date.
- A test with the current directory found 127 linked 2024 filings, 44 of them shared. Duplicating net revenue on every linked site would inflate about $101.2 billion to $291.0 billion. Prevent that join in downstream analysis.
- Treat current provider links as a snapshot. Retain unmatched filings for historical analysis. Avoid silent survivor filtering, especially for distress outcomes.
- Evidence and review precede publication. Keep generated databases, raw provider archives, restricted records and downloaded extracts out of source control. No previously declined data payloads are authorized by this plan.

## 2026-12-13 · implementation and review

- The browser uses the already released, verified tables. DuckDB and Parquet form an independent offline verification path. No database connection, credential or hosting subscription is needed on Pages.
- Keep a single history row per verified certificate and year. Do not join on a similar name. The Wyoming filing with an inconsistent identifier remains excluded. Carthage's change of certificate requires explicit historical review.
- Treat a negative patient service margin as a specific filing outcome. Closure, insolvency and aid eligibility are different questions. Compare all fitting methods against transparent baselines, preserve failed comparisons and publish the coverage actually observed.
- A ZIP prefix is an approximate origin. Grouped shares cannot identify patients moving between specific hospitals. Keep third-party state retrieval behind the explicit Load buttons. Copy link preserves the view, hospital and market filters in the URL fragment. Individual scenario inputs stay in the tab.
- An independent check found six missing CMS fields and insufficient manifest checks. Rebuilds now preserve all 26 columns and reject tampered coverage, dates and pinned FY2024 totals. Use the full panel build in the handoff. Earlier partial builds are superseded.

## 2026-12-13 · payer summaries

The owner explicitly approved public GitHub and Pages use of the reviewed rounded payer shares, 660 negotiated rates and source checks only. Keep raw files, full extracts, rejected snapshots, databases and patient records out of the repository. The small package is a new 2024 certificate mix and 2026 facility price comparison. Future scope changes require separate review. Do not attribute a system contract to another site or treat mixed coverage as a pure commercial category.
