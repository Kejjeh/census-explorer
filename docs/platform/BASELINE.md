# Reproduce the hospital release and check a handoff

Use a full GitHub clone with Python 3.11+ and Git. The workbench preview and financial checks also need Node 24. Start with a short directory path on Windows. For a branch under review, switch to that branch after cloning.

```sh
git clone --branch review/atlas-workbench https://github.com/Kejjeh/census-explorer.git hospital
cd hospital
git status -sb
git rev-parse HEAD
python -B -m unittest tests.test_hospital_baseline tests.test_hospital_handoff
python -B -m census_explorer.hospital_baseline --out artifacts/published
python -m http.server 8020 --bind 127.0.0.1 --directory artifacts/published
```

Open [Hospital Intelligence](http://127.0.0.1:8020/intelligence/) or [Atlas](http://127.0.0.1:8020/atlas.html). Use a new output directory or omit `--out` to verify in temporary storage. The replay reads local Git objects with lazy fetching disabled. A shallow, single-branch or partial clone can lack the three histories. Use a full clone. Do not substitute the newest branch tips for missing objects.

## What the check proves

The December site manifest records `58ddeb58a2aef9410ce8eada6d34f5768b8664f6+dirty`. It cannot identify the original working files exactly. The replay uses these known snapshots and verifies the result against the published Git trees. It does not require the private December workspace.

| Pinned revision | Role |
| --- | --- |
| [cbadae0](https://github.com/Kejjeh/census-explorer/commit/cbadae030766a6563163c81d77c20e5b3592936a) | Preserved public data, inventory and digest inputs for the pre-dashboard directory |
| [283395f](https://github.com/Kejjeh/census-explorer/commit/283395f9042519fd3936c778faf6c8516f23551a) | Archived templates, landing generator and payer groups. Restore digest substitutions and historical line endings, then compare all 2,099 files and 2,096 SHA-256 entries |
| [1b35bec](https://github.com/Kejjeh/census-explorer/commit/1b35bec4fb6bc3dddf13ab7eccaadf8c02f3a7c5) | Recover 187 published NY reports from the earlier Atlas. Check vintage, report identity, provider and net patient revenue against the peer data |
| [656e32e](https://github.com/Kejjeh/census-explorer/commit/656e32e20b2546982c0ad2615cc08934d70c07ee) | Historical Atlas generator rebuilds the dashboard, directory navigation and digest changes |
| [3ef6bc9](https://github.com/Kejjeh/census-explorer/commit/3ef6bc9c17ef901a09e18611aeaf742edb0cbeb0) | Copy the 43 reviewed Intelligence and four Model Lab assets from source |
| [f14778b](https://github.com/Kejjeh/census-explorer/commit/f14778b0fc83c0294f7f52538ded038a501c2909) | Final comparison target. Require all 2,147 paths and Git blobs plus all 2,097 listed SHA-256 values |

The script executes the two pinned Python generators in isolated subprocesses. Review changes to pins as code. A successful run verifies the stored release, including files outside the old digest inventory. Check the current remote with `git ls-remote origin refs/heads/gh-pages` before comparing against a newer deployment. Runtime requests to external sites and browser behavior require separate checks.

The public data, historical metadata and CMS figures above are preserved inputs. This cannot independently authenticate the original NY, Census or CMS downloads, prove which site a filing covered, or verify the original dirty checkout. For a raw refresh see [Atlas inputs](../ATLAS.md), [warehouse](WAREHOUSE.md) and [acquisition](ACQUISITION.md). Retain source dates, SHA-256 checks, licensing and reporting boundaries. Keep private materials outside Git.

## Review current development separately

Use [Development](DEVELOPMENT.md) to regenerate the two financial pages, comparison CSV and hospital preview. Never deploy the historical replay as a new release. The [replay workflow](../../.github/workflows/hospital-baseline.yml) runs on relevant PR changes, checks the frozen baseline and independently regenerates the workbench financial files. It has read-only repository permissions. The regular test workflow covers other PRs. Neither job approves a method or publishes a site.

Keep a separate clone or worktree for each author and a disposable checkout for independent verification. Use a dedicated review branch from the agreed base. Record base and head hashes, affected reporting units, evidence, before-and-after results, test commands, limitations and open decisions on the PR. For stacked PRs compare each change with its actual parent. Recheck if the parent or head changes. Link consequential decisions to [the decision log](DECISIONS.md).

## Two-hour handoff window

```sh
python -B -m census_explorer.hospital_handoff
python -B -m census_explorer.hospital_handoff 9 10 11 --minutes 120
```

The first command lists open same-repository Claude branches. The second checks the named PRs every five minutes, stopping when all are open and out of draft or when the window expires. Substitute the current PR numbers. It makes unauthenticated read-only public GitHub requests, prints status changes and reports missing PRs separately. A lookup failure or missing PR is inconclusive. Keep the process running and the machine awake. It cannot launch another assistant, send notifications, inspect CI, approve or merge. An active coding session can use this output to start its own review.

Use an explicit end condition for unattended work. Require independent review of financial methods, identity mappings and release candidates. Rebuild expected results before reading the proposed answers. Report findings against exact revisions. Stop after two correction rounds or sooner for a material policy choice, missing access or a potential charge. Leave approval, merges and deployment to the owner.

## Pilot handoff for Claude work on 15 December

Review base `3d0b4c8`. Run `python -B tests/verify_hospital_pilot.py` with the Git objects from [#9](https://github.com/Kejjeh/census-explorer/pull/9) at `1a65af6` and [#10](https://github.com/Kejjeh/census-explorer/pull/10) at `10df921`. This manual check is fixed to the original draft heads and reads data without running either PR. The historical warning below is an expected finding, so a zero exit code does not clear it. A subsequent revision needs a fresh review.

**#9 requires follow-up.** JS exclusions agree with the CSV across 3,270 site-years. In 2024 nine separate filers, one other filer and one later opening are withheld. However, [linkScope in app.js](https://github.com/Kejjeh/census-explorer/blob/1a65af6adbd652c5874e9b1744f1daca6a3d9e3c/intelligence/app.js) counts current sites for a certificate when describing multi-year histories. Across 35 sites and 21 certificates, that count differs from the year-specific coverage for 281 site-years, including 127 single/multiple changes. These are scope discrepancies, not 281 proven dollar errors.

For example, Arnot Ogden (PFI 116) was the only covered current site in the 2019 crosswalk. St. Joseph's (118) filed separately that year. Both are linked to 0701000H in 2024. For a single year display the matching count for that year. For a time series flag scope changes, and avoid claiming exclusive campus financials from one directory match. Test both years and the historical chart, export and brief. Independently confirm historical ownership before assigning amounts to individual campuses.

**#10 is stacked on #9.** Decimal calculations from the base filing CSV matched all six exported scenarios for 164 filings, covering 2030 operating results, five-year operating gaps and 120 complete cash paths per scenario. The remaining 44 cash paths stay blank. The check uses a cumulative reserve deficit and compares rounded dollars. Elapsed growth raises the adverse operating gap from $36.830B to $50.409B. The flat bridge remains a separate assumption. The owner must decide the default. Do not add cash requirements to operating gaps.

**#11 at 0ba7133.** Applied only its preview and test changes in a disposable checkout of #10. All 21 tests passed with `python -B -m unittest tests.test_financial_links tests.test_five_year tests.test_hospital_preview`, and staging succeeded. The reference check covers static dependencies. Interactive browser acceptance remains separate.
