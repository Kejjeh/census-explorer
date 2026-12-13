# Handoff · New York Hospital Atlas

Resume on [review/atlas-workbench](https://github.com/Kejjeh/census-explorer/tree/review/atlas-workbench) in [draft PR 8](https://github.com/Kejjeh/census-explorer/pull/8). Read the repository instructions, [context](PROJECT_CONTEXT.md), [architecture](ARCHITECTURE.md), [roadmap](ROADMAP.md), [data dictionary](DATA_DICTIONARY.md), [methods](METHODOLOGY.md), [decision log](DECISIONS.md) and [validation](VALIDATION.md).

## Current checkpoint · 2026-12-13

[Hospital Intelligence](https://kejjeh.github.io/census-explorer/intelligence/) is available alongside the existing [Atlas](https://kejjeh.github.io/census-explorer/atlas.html) and [Model Lab](https://kejjeh.github.io/census-explorer/models/). Source work remains a draft. No merge into main was performed. All 14 CMS editions passed the [source audit](CMS_HISTORY.md). See [revenue and prices](PAYERS.md) for payer estimates and negotiated rates and [commercial mix](COMMERCIAL.md) for the separate inpatient volume analysis. Forecast and service loss results carry performance warnings. See [what was actually tested](VALIDATION.md).

| GitHub checkpoint | Contents |
|---|---|
| [e2340f2](https://github.com/Kejjeh/census-explorer/commit/e2340f260ac7fe753ea336298d4db4b6b2a71504) | Documentation before implementation, original project knowledge and release boundaries |
| [8725c51](https://github.com/Kejjeh/census-explorer/commit/8725c516e0bcce8dd585dc295841bd2002fee7e2) | First reconciled warehouse |
| [929cba5](https://github.com/Kejjeh/census-explorer/commit/929cba5879bb9e675548e1584bd1e9934daa46d6) | CMS intake and browser implementation used for release |
| [2d659eb](https://github.com/Kejjeh/census-explorer/commit/2d659eb828b3bcd8f27dad39b911fbea8525e627) | All 26 fields, source acquisition, manifest validation and browser tests in CI |
| [c11a710](https://github.com/Kejjeh/census-explorer/commit/c11a7107c29e2de17181dcfc93f1baac9d6383ea) | Pages addition of 13 code files under `intelligence/`. Initial tree was `cca431de7f5a1ac6bb67d8a9e29efc2bf076c902` |
| [5094c18](https://github.com/Kejjeh/census-explorer/commit/5094c184761bdd92ccfa5305f853990cdc336a21) | One-command release audit and shareable market selection |
| [04ac70f](https://github.com/Kejjeh/census-explorer/commit/04ac70fb058a9fb73b7f1597b5ad7179835c9a12) | Latest audited implementation. Includes delayed-map test and the preceding app and cache-version changes |
| [d1ff489](https://github.com/Kejjeh/census-explorer/commit/d1ff489b120b502ddb7cdc11b06cce70fe0a56c5) and [40a57aa](https://github.com/Kejjeh/census-explorer/commit/40a57aad3423b9ff9efe507c8e2706ad7525cf29) | Pages updates confined to market filters, site labels, loading state and asset versions in `intelligence/` |

## Resume safely

- Check branch heads, git status and the production release before continuing. The source tree can be identical even when the local and GitHub commit SHA differ. Compare Git trees before incremental pushes.
- Locate a verified December site with data/digests.json and data/hospitals/{registry.json,compare,peers}. Keep it read-only. The separate CMS FY2024 source is documented in [ATLAS.md](../ATLAS.md). All build destinations must be fresh and outside the reviewed input.
- Preserve the 14 working pages and the existing Model Lab. Do not promote a model based on a single metric. Do not publish unreviewed data, overwrite the public root or run the unrelated Census Pages rebuild.
- For rollback, revert only the affected reviewed commit on its own branch, check the parent and inventory, then rerun the release checks. Never force a branch or overwrite concurrent work.

## Warehouse checkpoint

The [warehouse](WAREHOUSE.md) includes New York discharge history, financial filings, service mix, clinical groups, capacity and a separate provider panel. The original approved inputs are the December export `hospitals-20261212T234725+0000` and the FY2024 national CMS CSV. A repository checkout alone does not contain them. A source refresh or a clone of the current public site may differ from that export.

With Node 24 and an isolated CPython 3.13 environment, use a fresh private output path. The audit generates its own warehouse, CMS panel, test products, logs and success record. Nothing in the audit output should be published.

```sh
python -m pip install -r requirements-analytics.txt
python -B -m tests.verify_platform --site /path/to/december/pages --hcris /path/to/CostReport_2024_Final.csv --out ../work/verified-01
```

## Next work in order

1. Use the [full backfill and offline audit commands](CMS_HISTORY.md) for a 14-edition warehouse. The original shorter command above only includes FY2024. The full history is available on demand in Finances. Verify a changed release independently before updating source pins.
2. Validate historical provider links before reporting hospital-level liquidity trends. Preserve shared and missing certificates. Review historical changes in filing scope and calendar coverage. A current directory entry does not imply historical continuity.
3. For the next true holdout year, freeze the model, origin availability and comparison population in advance. Report error, calibration and interval coverage by horizon and hospital size. Keep estimates exploratory until the [model warnings](MODELS.md) are resolved on independent data.
4. On a new Atlas release, inspect source schemas and scope before changing the seed and table pins in `intelligence/source.js`. Rebuild and reconcile the full release. After each JS or CSS edit, update the matching `?v=` in `intelligence/index.html` to the first ten hex characters of the LF-normalized SHA-256. Run both test paths in [Validation](VALIDATION.md). Record changes and limitations in this directory.
5. Preserve the original Atlas routes and the Model Lab. The standalone deployment has no navigation change on older pages. To roll back, review intervening changes and revert the affected Pages commits on that branch, newest first. A full rollback of this series removes only `intelligence/`. Inspect the resulting diff and check the old URLs. Never use a source branch as a Pages deployment tree.

## CMS and payer update

[Source intake](https://github.com/Kejjeh/census-explorer/commit/ae71567c04564e8c1d44eed2927a3af2ddbae7a6), [financial interface](https://github.com/Kejjeh/census-explorer/commit/032c2e35c20458715bb8db483cf51474ef2269c4), [review workflow](https://github.com/Kejjeh/census-explorer/commit/ed86c3f5828540e7973aae25f3e33f22e47c3fa5) and [four-file Pages change](https://github.com/Kejjeh/census-explorer/commit/473af8fe128c5432ee88b755874e4a55cc04cd2a) extend the preceding series. This is the previous CMS checkpoint. Revert later releases first for a Pages rollback. Retain the original attribution and checksum evidence. Verify every source pin against CMS when making any update. Run the regular suite, the full public CMS check and the local offline audit. See [CMS history](CMS_HISTORY.md) for the two distinct input paths.

## Commercial revenue and rates

[Implementation](https://github.com/Kejjeh/census-explorer/commit/2492c1200f8cf28486221fc08fec74be478c1281) and [Pages change](https://github.com/Kejjeh/census-explorer/commit/53383b8a19393006a8d299097516240186a81b97) add the [payer module](PAYERS.md). The owner's scoped exception is in [decisions](DECISIONS.md). Only the reviewed small package belongs in the site. Raw archives and analysis intermediates stay outside source control. For rollback review the Pages diff, then revert the seven-path change on gh-pages.

For updates, preserve the timestamped public file checks, confirm PFIs against each filing, and review the classification limits for managed care. Check the approved package digest in the Python and JS validators and update version queries after JS edits. The approved package was derived with 15 archived ICRs and 11 NYC sources. The Stony Brook comparator references the pre-existing three-site releases. SBH has filing estimates, with no published negotiated rate verified by this pipeline. The historical effects are analytical checks only.

## Phases 10–19 · documentation checkpoint before implementation

Start with [scope and gates](ROADMAP.md), [architecture](ARCHITECTURE.md), [methods](METHODOLOGY.md) and [verification](VALIDATION.md). Source starts at `15d471daffbf7c54c99e105c0bed766625bbc6e3` on review/atlas-workbench. Pages starts at `53383b8a19393006a8d299097516240186a81b97`. Keep both branch histories independent, with no main merge. Preserve current release and all earlier decisions except the new owner authorization for reviewed public summaries. Resume by comparing local trees to GitHub, inventorying input hashes and checking unfinished gates. Run implementation, independent review, source commit, CI, allowlisted Pages diff and live acceptance in that order. Roll back with a new revert of just the reviewed Pages paths against a confirmed parent. Record any data or analysis deferrals explicitly.
