# Decision log

## 2026-12-13 · baseline

- Keep development on review/atlas-workbench. It is attached to draft PR 8. Leave main and gh-pages independent. Never assume the reviewed release and the newest source build are identical.
- Use a local analytical warehouse. DuckDB and Parquet are approved for optional warehouse use. Existing core tests and offline dashboard generation remain independent. No paid infrastructure or server is required.
- Start from the reviewed December hospital release with its digest inventory. Source dates differ. Preserve release identity and time scope rather than inferring a common observation date.
- A test with the current directory found 127 linked 2024 filings, 44 of them shared. Duplicating net revenue on every linked site would inflate about $101.2 billion to $291.0 billion. Prevent that join in downstream analysis.
- Treat current provider links as a snapshot. Retain unmatched filings for historical analysis. Avoid silent survivor filtering, especially for distress outcomes.
- Evidence and review precede publication. Keep generated databases, raw provider archives, restricted records and downloaded extracts out of source control. No previously declined data payloads are authorized by this plan.
