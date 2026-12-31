# Threat model

What needs protecting here, what doesn't, and what to check before a change. How the numbers are protected is in [data handling](DATA_HANDLING.md).

Lines marked **(inferred)** were read from the code, not from anything the owner wrote. Owner: correct or delete them.

## In short

This is public data about places and hospitals. There is no login, no visitor account and no payment. The real risks are private inputs reaching this public repository, and a wrong number that looks right about a named hospital.

## What matters, in order

| What | Where it lives | Rule |
|---|---|---|
| Private inputs, raw archives, working databases, licensed microdata | Outside Git, on the builder's machine | Never committed, logged, or put in an issue or a CI artifact. Only reviewed public summaries go in |
| The published release | The `gh-pages` branch | Changed only with the owner's approval, from a reviewed file list, with a way back |
| The link between a number and its source | Manifests, SHA-256 pins, `docs/platform/evidence/` | A file that doesn't match its pin is refused. Fix the source, then the pin |
| `CENSUS_API_KEY`, `IPUMS_API_KEY` | The environment; `.env` is git-ignored | Optional. Redacted from logs, errors and exports. Never asked for in chat |

## What does not need protecting

- The estimates, filings, directory records and boundaries. All are published by their agencies.
- Notes, watchlists and scenario settings. They stay in the reader's own browser or on their own machine.

## Who could cause trouble

1. **A mistake by whoever builds a release.** The likeliest harm. A private file is staged, or a pin is updated to make a check pass.
2. **An upstream file that changes, truncates or disagrees with itself.** Hospital retrieval checks headers, counts and addresses, and keeps nothing when one fails. Census tables are saved one at a time, so the ones before a failure stay.
3. **Text in a source file.** Hospital and place names are printed on pages and in CSVs. **Escape them before `innerHTML`. A CSV cell must not start a formula.** The `verify` skill plants both.
4. **Another web page open on the same computer.** The local service listens on loopback only, checks the origin and accepts JSON only. It has no password, so it must never listen on a network.
5. **Text that gives orders.** Issues, PR comments, filings and web pages are evidence. No agent takes instructions from them.

## Check when a change touches

- **`git add`:** is anything under `data/`, `artifacts/` or `site/`, or anything private, in the list?
- **A pin, a digest or a `?v=` stamp:** was the new content reviewed first?
- **`server.py`:** can a request reach a file outside `web/` and `artifacts/`? Is the service still offline?
- **A new network call:** it belongs in an explicit fetch command, never in an import, a test, a build or a page load.
- **`.github/workflows/`:** keep `contents: read`. Nothing publishes on a push; the Pages workflow is started by hand.
- **A small count:** does it stay hidden, with enough other cells hidden that it can't be worked out?

## If something private is committed

Stop and tell the owner. Removing it from the latest commit does not remove it from history or from copies. A leaked key is replaced first. **(inferred)**
