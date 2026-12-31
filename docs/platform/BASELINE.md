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

In a full clone with Node, `tests.test_hospital_baseline` also stages the hospital preview and checks the current application against the release tables: linked filing counts, payer shares, site profiles, funding and price benchmarks. Without the pinned Pages commit or Node, those checks are reported as skipped.

## What the check proves

Of 2,147 published files, the replay regenerates 27 and copies 2,120 from pinned trees. A byte match establishes neither owner approval nor full source coverage. See the [dated pilot](evidence/pilot-2026-12-15.md) for earlier findings.

Run `python -B -m census_explorer.hospital_baseline --check-cms` to explicitly download FY2024 and verify the digest, report IDs, names, CCNs, fiscal dates and all 13 fields for 187 NY records. Use `--cms-file PATH` instead for an offline CSV. Each check runs alone unless combined with `--out`. The directory inputs require separate verification.

The December site manifest records `58ddeb58a2aef9410ce8eada6d34f5768b8664f6+dirty`. It cannot identify the original working files exactly. The replay uses these known snapshots and verifies the result against the published Git trees. It does not require the private December workspace.

| Pinned revision | Role |
| --- | --- |
| [cbadae0](https://github.com/Kejjeh/census-explorer/commit/cbadae030766a6563163c81d77c20e5b3592936a) | Preserved public data, inventory and digest inputs for the pre-dashboard directory |
| [283395f](https://github.com/Kejjeh/census-explorer/commit/283395f9042519fd3936c778faf6c8516f23551a) | Archived templates, landing generator and payer groups. Restore digest substitutions and historical line endings, then compare all 2,099 files and 2,096 SHA-256 entries |
| [1b35bec](https://github.com/Kejjeh/census-explorer/commit/1b35bec4fb6bc3dddf13ab7eccaadf8c02f3a7c5) | Recover 187 published NY reports from the earlier Atlas. Check vintage, report identity, provider and net patient revenue against the peer data |
| [656e32e](https://github.com/Kejjeh/census-explorer/commit/656e32e20b2546982c0ad2615cc08934d70c07ee) | Historical Atlas generator rebuilds the dashboard, directory navigation and digest changes |
| [3ef6bc9](https://github.com/Kejjeh/census-explorer/commit/3ef6bc9c17ef901a09e18611aeaf742edb0cbeb0) | Copy the 43 published Intelligence and four Model Lab assets from source |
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
