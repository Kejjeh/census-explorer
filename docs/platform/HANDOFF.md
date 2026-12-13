# Handoff · New York Hospital Atlas

Resume on [review/atlas-workbench](https://github.com/Kejjeh/census-explorer/tree/review/atlas-workbench) in [draft PR 8](https://github.com/Kejjeh/census-explorer/pull/8). Read the repository instructions, [context](PROJECT_CONTEXT.md), [architecture](ARCHITECTURE.md), [roadmap](ROADMAP.md), [data dictionary](DATA_DICTIONARY.md), [methods](METHODOLOGY.md), [decision log](DECISIONS.md) and [validation](VALIDATION.md).

## First durable checkpoint

The December release and existing source have been reviewed. Development begins after this documentation checkpoint. The current goal is the ten phases in the roadmap. Keep all source changes in Git and record the next step and evidence after each group of phases.

- Check branch heads, git status and the production release before continuing. The source tree can be identical even when the local and GitHub commit SHA differ. Compare Git trees before incremental pushes.
- Locate a verified December site with data/digests.json and data/hospitals/{registry.json,compare,peers}. Keep it read-only. The separate CMS FY2024 source is documented in [ATLAS.md](../ATLAS.md). All build destinations must be fresh and outside the reviewed input.
- Preserve the 14 working pages and the existing Model Lab. Do not promote a model based on a single metric. Do not publish unreviewed data, overwrite the public root or run the unrelated Census Pages rebuild.
- For rollback, revert only the affected reviewed commit on its own branch, check the parent and inventory, then rerun the release checks. Never force a branch or overwrite concurrent work.

## Warehouse checkpoint

The [warehouse](WAREHOUSE.md) has been built and reconciled from the December release. In a separate environment with CPython 3.13, install the optional packages with `python -m pip install -r requirements-analytics.txt`. The existing standard library test path remains available. Never place release files or the warehouse under the public root. Independent review has verified the site and certificate joins, patient service results and full Parquet round trip. The annual CMS extension is separate.
