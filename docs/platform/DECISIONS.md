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

## 2026-12-13 · phases 10–19

The owner authorized validated, derived public hospital summaries and charts, public data acquisition, independent agents and open-source dependencies for this release. This expands the previous payer-only scope. It excludes raw archives, large databases, unrounded working panels, private material and patient records. Retain the initial approval history. Keep the two release branches separate. Do not push the complete Atlas build or merge the source workbench as part of this publication.

Prefer explicit denominators over a single distress score. Hold out uncertain provider matches and unit conversions. Publish no new clinical or operational prediction. Keep the research assistant deterministic, document unsupported questions and never transmit a private watchlist. Add-ons are priced historical schedules, with no automatic revenue accrual. Use explicit state requests for market histories. Continue to charge no paid API or external hosted database to the owner.

## 2026-12-13 · Commercial definition and funding sensitivity

Use a broad mixed managed-care revenue proxy by default. Retain the narrow component and make product attribution a local sensitivity. Never apply these filing categories to SPARCS primary coverage or to plan eligibility. Use [both definitions](MIX.md) on common observations for inference.

The [support test](SUSTAINABILITY.md) uses observed reconciled VAP plus VAPAP amounts. Government grants are an alternative stress case. Unknown support prevents a claim of independence. Spending ceilings are explicit assumptions. No patient records, raw statements, payment archives, unrounded private calculations or databases were added to Pages. The owner's authorization covers derived public hospital summaries and visualizations. Continue to preserve prior release integrity.

## 2026-12-15 — Hospital source and handoff pilot

Use `review/atlas-workbench` as the integration base until the owner approves a transition. Keep the [historical release replay](BASELINE.md) independent of development changes. Verify identity, financial methods and release candidates against the specific reviewed commits. Use this log for material decisions, PRs for evidence and unresolved questions, and separate checkouts for concurrent edits. Draft status, matching bytes and passing tests each establish different facts. None grants permission to publish.

## 2026-12-15 — Hospital PR ownership

Use `review/atlas-workbench` as the development base pending an owner decision. Claude owns its implementation branches. Codex maintains shared verification and governance on its own branches. Each author addresses independent findings on their own branch only. Link this log from the PR and identify the actual base and head. Record evidence, limitations, checks and unresolved decisions. After two correction rounds escalate to the owner. Never infer approval from a label, shared account, matching bytes or passing CI.

A current financial review must distinguish missing observations from zero, preserve period and entity boundaries, and separate revenue, cash, advances, recoupments, settlements, capital and modeled scenarios. The five-year default remains open. Release, merge and spending decisions stay with the owner.

## 2026-12-25 — Five-year growth timing settled

The owner made elapsed fiscal years the final default for growth in the [five-year outlook](FIVE_YEAR.md#growth-timing-revision). Growth compounds over every fiscal year since each report's own year end. The original flat 2025 bridge stays selectable, and the comparison CSV keeps its results. This replaces the 2026-12-15 statement above that the default remains open. Nothing about it is open or proposed. This entry approves no merge, release or publication.
