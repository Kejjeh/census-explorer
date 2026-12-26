# Hospital development from GitHub

Use this guide for Codex, Claude Code and human review. The hospital application lives in the Census Explorer repository. The [workbench](https://github.com/Kejjeh/census-explorer/tree/review/atlas-workbench) holds active development in [draft PR 8](https://github.com/Kejjeh/census-explorer/pull/8). Check GitHub for current status, reviews and checks. The original PR description predates the financial modules. The [handoff](HANDOFF.md) tracks analytical decisions and release limits.

For an exact reconstruction of the public release, the source map and read-only PR monitoring, see [Baseline and handoff](BASELINE.md). The hospital preview below includes work under review.

## Start in a fresh terminal

Use Git, Python 3.11+ and Node 24. Choose a short parent directory on Windows. A normal clone downloads the published history used for staging. The preview does not need a database, credentials, npm install, previous conversation or local data cache.

```sh
git clone --branch review/atlas-workbench https://github.com/Kejjeh/census-explorer.git hospital-intelligence
cd hospital-intelligence
git status -sb
git rev-parse HEAD
python -B -m census_explorer.hospital_preview
python -m http.server 8020 --bind 127.0.0.1 --directory artifacts/hospital-preview
```

Start at [Hospital Intelligence](http://127.0.0.1:8020/intelligence/). The footer links to the [support ledger](http://127.0.0.1:8020/intelligence/ledger.html) and [five-year model](http://127.0.0.1:8020/intelligence/five-year.html). Both are standalone HTML files inside the same application. Each embeds its inputs and can also be opened directly. Review links do not imply live deployment.

The [Atlas](http://127.0.0.1:8020/atlas.html) and [Model Lab](http://127.0.0.1:8020/models/) share this preview. Use the paths above. The preview stages the hospital subset and omits the general Census home page. For a single-branch or shallow checkout missing the pin, use `python -B -m census_explorer.hospital_preview --fetch` to explicitly retrieve it from origin. Use a normal clone if Git was configured for partial downloads.

The preview is a snapshot. After edits, stop the server, stage again with `--out artifacts/preview2` and serve that directory instead. Use a new output path each time. Only tracked assets in intelligence and models are copied, including edits. Stage intended new browser files with Git first. Never serve the repository root or use preview output to replace the complete Pages site.

## Find the source

| Component | Where to edit |
| --- | --- |
| Hospital Intelligence | [HTML](../../intelligence/index.html), [router](../../intelligence/app.js), [styles](../../intelligence/style.css), feature modules and public JSON in the same folder |
| Support ledger | [Python](../../census_explorer/ledger.py), [template](../../census_explorer/ledger.html.in), [method](LEDGER.md) |
| Five-year comparison | [Python](../../census_explorer/five_year.py), [template](../../census_explorer/five_year.html.in), [scenario engine](../../census_explorer/five_year.js), [export](../../census_explorer/outlook_export.cjs), [method](FIVE_YEAR.md) |
| Browser data integrity | [Source loader](../../intelligence/source.js), [summary hashes](../../intelligence/release.js), [reviewed evidence](evidence/). Verify sources before updating pins. Keep script and style version queries aligned with the first ten SHA-256 digits of the LF bytes. |
| Staging and browser checks | [Preview](../../census_explorer/hospital_preview.py), [workflow](../../.github/workflows/financial-review.yml), [data checks](../../tests/verify_financial.cjs) |
| Atlas generation | [Assembler](../../census_explorer/atlas.py), [page generator](../../census_explorer/atlas_pages.py), `web/atlas*`, [build prerequisites](../ATLAS.md) |
| Historical directory and Census build | [December source archive](https://github.com/Kejjeh/census-explorer/tree/283395f9042519fd3936c778faf6c8516f23551a) includes the historical site builder, comparison, peers, systems and ingestion modules. Use a separate checkout for historical work. |

The preview rebuilds `atlas.html` from the current `web/atlas*` source around the published records. It imports the other published Atlas pages and approved public data from [the pinned Pages commit](https://github.com/Kejjeh/census-explorer/tree/f14778b0fc83c0294f7f52538ded038a501c2909). Change the pin in both preview and workflow together after review. The archive preserves recovered generator code. Rebuilding every historical release from raw inputs requires additional downloads, versioned captures and reconciliation. See [warehouse](WAREHOUSE.md), [acquisition](ACQUISITION.md) and [history](CMS_HISTORY.md). Keep raw archives, patient records, private captures, credentials and large databases out of Git. Only reviewed public summaries belong in the app.

## Rebuild and verify

From the repository root with a clean checkout, these commands should reproduce the financial pages and existing export without a source download.

```sh
python -B -m census_explorer.ledger
python -B -m census_explorer.five_year
python -c "from pathlib import Path; import subprocess; Path('docs/platform/evidence/five_year_comparison.csv').write_bytes(subprocess.check_output(['node','census_explorer/outlook_export.cjs']))"
git diff --exit-code -- intelligence docs/platform/evidence
python -B -m unittest tests.test_intelligence tests.test_five_year tests.test_ledger
python -B -m unittest discover -s tests -t .
```

For intentional changes, inspect differences and commit the generators, expected output, provenance and tests together. The full suite uses loopback and some optional dependencies. Report skips and failures. The financial workflow runs on matching pushes to the workbench when the commit subject starts with `Verify financial workspaces`. Confirm the job actually ran on the relevant code. A skipped check does not establish browser acceptance.

## Collaborate without overwriting work

1. Start each tool in a separate clone or Git worktree. Fetch origin, record the common base SHA and create separate task branches from `origin/review/atlas-workbench`. For example, use `git switch -c claude/ledger-check origin/review/atlas-workbench` in one clone and a different branch for Codex in the other.
2. Read [AGENTS.md](../../AGENTS.md), [handoff](HANDOFF.md), [methodology](METHODOLOGY.md) and [validation](VALIDATION.md). Assign separate files. Have one integrator regenerate shared HTML, hashes and exports after combining edits. Preserve missing values, fiscal periods and legal entity scope.
3. Open changes against the workbench. Record base and head SHAs, source changes, tests, exceptions and outstanding work. Review each other's diffs. Do not force-push, merge the archive wholesale or assume a green check constitutes approval.
4. Keep publishing separate. The default branch alone lacks the current hospital workbench. The generated `gh-pages` branch serves the public site. Preserve the previous live SHA for rollback, check the complete staged site and obtain release approval before deployment. Keep scenario results in review until their policy assumptions and intervention limits have been assessed.

### Starter instruction for either assistant

> Work from review/atlas-workbench in Kejjeh/census-explorer. Read AGENTS.md, docs/platform/DEVELOPMENT.md and docs/platform/HANDOFF.md. Record your base SHA, create a dedicated task branch, reproduce the preview and run the relevant tests. Report changes, verification and unresolved issues. Keep private inputs out of Git and leave production unchanged.
