# Agent guide

@AGENTS.md

`AGENTS.md` (imported above) holds the review rules for census data here. They apply in full and win over anything below.

## Hospital Intelligence

Start with [the shared development guide](docs/platform/DEVELOPMENT.md) and [handoff](docs/platform/HANDOFF.md).
Use a dedicated task branch from `review/atlas-workbench`. Run `python -B -m census_explorer.hospital_preview`
in a normal clone. The ledger and five-year model are review pages. Protect private inputs and leave
production alone during development. The Census-only publishing instructions below cannot deploy the hospital application.

## Census Explorer

The original Census workflow builds briefs from 2019-2023 ACS five-year county and tract data.
It uses Python 3.11+ and plain HTML, CSS and JS in `web/`. Hospital analytics have separate
optional dependencies. See [data handling](docs/DATA_HANDLING.md).

## Commands (verified from repo root, Windows)

```bash
python -m pytest -q
python -B -m unittest discover -s tests -t .
python -m census_explorer.cli fixtures build          # offline; writes data/fixture-processed/
python -m census_explorer.cli serve --data-dir data/fixture-processed   # fixture mode at http://127.0.0.1:8765/
```

- CI (`.github/workflows/tests.yml`) runs the unittest command above, with Node, on every push to `main` and every PR.
- Check the actual skip reasons for platform, optional dependency and live integration tests.
- **Run the Node tests through pytest/unittest, not by hand.** `tests/js/*.test.js` are launched by
  `test_ui_core.py`, `test_hospitals.py` and `test_site_build.py`; the round-trip test needs
  `CENSUS_EXPLORER_ROUNDTRIP`, which `test_site_build.py` builds and sets. They skip if `node` is missing.
- **Network commands (explicit, keyless, free; large downloads):** `fetch all --release acs5_2023`
  (~435 MB of tables + ~92 MB roster), `reconcile --fetch`, `reference refresh`, `hospitals fetch`,
  `smoke`. Never run them unless the task needs a new retrieval.
- **Not verified on this machine (no `data/` cache here):** `build`, `serve` on real data,
  `verify manifests|catalog`, `export`, and `site build --base /census-explorer/ --out site`.
  They need a completed `fetch all` + `build`; see `docs/USAGE.md` and `docs/RUNBOOK.md` for expected output.

## Architecture map

| Path | Role |
|---|---|
| `census_explorer/cli.py` | CLI entry point (`python -m census_explorer.cli <command>`) |
| `census_explorer/retrieve/` | Census retrieval modules (Summary File, API, boundaries, roster, hospitals) |
| `pipeline.py`, `dataset.py`, `measures.py`, `metadata.py` | build the analysis dataset from the cache; resolve cells from official metadata |
| `sentinels.py`, `reference/` | Census annotation codes as meanings, never numbers |
| `geography.py`, `shapefile.py`, `scope.py`, `selection.py` | string GEOIDs, join accounting, scope, one validated selection |
| `compare.py`, `benchmark.py`, `reconcile.py` | comparison eligibility (refuse by default), benchmarks, published-row reconciliation |
| `provenance.py`, `snapshot.py`, `projects.py`, `exports.py`, `brief.py` | manifests, pinned saved projects, CSV/provenance/figure bundles, briefs |
| `server.py` | local loopback service; switches network off for its own process |
| `site.py` | static build for GitHub Pages (computes once; the page computes nothing) |
| `hospitals.py`, `retrieve/hospitals.py`, `config/hospital*.json` | Hospital Explorer phase 1 registry |
| `config/` | project scope, releases, measure catalog (`measures.json`), label semantics |
| `web/` | browser UI (`app.js`, `core.js`, `hospitals.js`, `publish.js`, `static.js`) |
| `tests/`, `fixtures/` | offline suite; small synthetic inputs |

## Conventions and gotchas

- **Publishing is a separate `gh-pages` checkout, never `main`.** The reviewed path builds
  `site/` locally and copies it into a temporary worktree `../census-explorer-pages` on `gh-pages`
  (`docs/DEPLOY.md`). `.github/workflows/pages.yml` is manual and does its own new retrieval, so it is
  not the reviewed build. Publishing needs the owner's go-ahead; don't touch `gh-pages` otherwise.
- Network access is always an explicit command. Imports, tests, build, serve and figure rendering
  must never fetch; `tests/` must stay offline.
- Unavailable is not zero; missing uncertainty is unavailable; period labels are never shortened
  ("2019-2023 ACS"); comparisons across boundary vintages are blocked. The README's
  "What the interface insists on" list is the contract; tests assert most of it.
- Fixture mode is synthetic and banner-marked. Nothing from it is a census finding.
- Git-ignored, generated, do not commit or hand-edit: `data/` (raw cache, manifests, processed
  datasets, projects), `artifacts/` (exports, release candidates), `site/`.
- Committed digests (`docs/*.sha256`) describe a specific release; don't regenerate them casually.
- Secrets: `CENSUS_API_KEY` (optional `--transport api` only) and `IPUMS_API_KEY` come from the
  environment; `.env` is git-ignored, `.env.example` lists names only. Never paste or commit a key.
- Set `PYTHONUTF8=1` on Windows if output encoding errors appear.
- Don't read into context: `data/`, `artifacts/`, `site/`, `docs/*.sha256`. `web/app.js` (2,700 lines)
  and `server.py` (1,650): search them, don't read whole.

## Skills for this repo

Use these optional helpers when installed. The repository instructions and tests work without them.

| Situation in this repo | Skill |
|---|---|
| A test fails, `reconcile` stops matching, a map/table/CSV value or count looks wrong | `diagnosing-bugs` |
| Writing or reviewing retrieval, measures, sentinels, joins or hospital matching, where a silent wrong number, dropped row or duplicate join is the risk | `sop-fail-loud` |
| A fix needs a methodology call: a denominator, boundary equivalence, comparison eligibility, a hospital conflict rule, which release to publish | `sop-owner-decision` |
| A change alters the static site, a release candidate, or committed `docs/*.sha256` digests | `sop-regenerate-outputs` |
| Adding a measure or fixing a data bug test-first (the offline suite is the safety net) | `tdd` |
| Proving a UI change works in the running app (fixture mode, `serve --data-dir data/fixture-processed`) | `run` |
| Changing the map legend, comparison chart or SVG figure export | `dataviz` |
| Changing `server.py` routes, the artifact route, or anything near credentials | `security-review` |
| Any commit (`safe-commit`); opening or merging a PR, with an independent review before merge | `safe-commit` / `sop-ship-pr` + `code-review` |
| A change moves a test count or makes this guide untrue | `sop-project-guide` |

## Before you finish any task

1. `python -m pytest -q` -> no failures. Check the skip reasons.
2. If you touched the UI: fixture-mode serve loads `/` and `/api/status` reports `"data_mode":"fixture"`.
3. No new network call outside `census_explorer/retrieve/`; no new third-party dependency.
4. `git diff --stat` -> only files you meant to change; nothing under `data/`, `artifacts/` or `site/`.

## Check your work end to end

Run the `verify` skill first (`node .claude/skills/verify/verify.mjs`, ~8 s, offline): it opens the real pages and uses them, the Census map and hospital directory on invented rows and Hospital Intelligence on the committed release. Expect `VERIFY PASSED`. What to build, how it should read and what is worth protecting: `docs/PRODUCT.md`, `docs/DESIGN.md`, `docs/SECURITY.md`.

## Lessons from past mistakes

When a review finds a mistake that could happen again, the fix PR adds a test for it. If a test can't catch it, the PR adds one line here instead. Keep this list short. Drop a line only when a test would catch the mistake anywhere it could happen again.

- A site's current operating certificate is not its past one. A site that joined another certificate must not show that hospital's filings, in any view (#9, then #17 for two views the first fix missed). When a rule is added, list every view that reads the same data.
- A skipped check looks green. Two release checks were failing while CI passed, because CI skipped them (#18).
- Growth over years runs from each report's own fiscal year end, not from the calendar year (#10).

## Model routing

Safe for Sonnet: docs, UI copy and CSS, adding offline tests, running the offline commands above,
fixture-mode checks.

Escalate to Opus: measures, denominators, universes and uncertainty; `compare.py` eligibility;
geography joins and boundary vintages; `sentinels.py`; provenance, manifests and project pinning;
`site.py` output contract; hospital registry rules; anything that conflicts with `AGENTS.md`
or `docs/DATA_HANDLING.md`. Per `AGENTS.md`, state the files and why before editing more than two.

For hospital branch ownership, financial safeguards and correction limits, follow the [shared decision log](docs/platform/DECISIONS.md). Keep release approval separate from verification.
