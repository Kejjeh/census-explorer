---
name: verify
description: Prove that a change works in the running product, end to end - Census Explorer and its hospital directory, Hospital Intelligence, the support ledger and the five-year page. Use after any change to census_explorer/, web/, intelligence/ or config/, before opening or merging a PR, when reviewing someone else's PR, and whenever you are about to say that a page or build works.
---

# Verify the running product

The offline suite checks functions, builds and rendered fragments. It never loads the pages in a browser-like window, so a renamed element, a map that ignores a filter or an unknown shown as 0 can pass it. This loads them.

What to build, how it should read and what to protect: `docs/PRODUCT.md`, `docs/DESIGN.md`, `docs/SECURITY.md`.

## 1. Use the products offline (about 7 seconds)

```bash
node .claude/skills/verify/verify.mjs                 # all three parts
node .claude/skills/verify/verify.mjs census          # or intelligence, or reviews
```

| Part | What runs | Data |
|---|---|---|
| `census` | The real build, hospital retrieval checks and `cli hospitals build`, the real local service, `web/`. Map, table, measures, sorting, export, brief, then the directory: hospitals and extension sites, roles, filters, map, search, profiles and their addresses, linked sites, beds, CMS list, CSV | Invented rows in `world.py`, through the rigs in `tests/` |
| `intelligence` | `intelligence/index.html` with every script it names: overview, finances, accounts, sustainability, the hospital menu | The pinned public release, read from this clone's own git history |
| `reviews` | `ledger.html` and `five-year.html` | What the pages carry |

It also changes one byte of a built file and of the release, and expects a refusal.

Pass: the last line is `VERIFY PASSED`. Exit 2 means jsdom, Python or the pinned release is missing; the message has the command. jsdom stays outside the repo.

When it fails, decide which of the two is wrong before editing either:

- **The product:** fix it.
- **The expectation,** because behaviour was meant to change: work the new answer out by hand from the rows in `world.py`, the committed evidence or the source filing. Never copy what the page printed.

If your change adds a view or a control, add a step in the same PR. An address the page isn't known to use fails the run and is named.

## 2. Run the offline suite

`python -B -m unittest discover -s tests -t .` Report the skips and their reasons. After an edit under `intelligence/`, the suite fails until the `?v=` stamp is updated (for a pinned data file: its pin in `release.js`, or `payers.js` for `NY-hospital-payers.json`, then that script's stamp). That failure says the stamp is old, not that the change is wrong or right.

## 3. What step 1 cannot see

- **Layout.** There is no CSS here. With a real browser, use the steps in `docs/ACCEPTANCE.md` (Census) and `docs/platform/DEVELOPMENT.md` (staged hospital preview), at desktop and 390 px.
- **Live figures.** The `census` part is invented data. It proves behaviour, never a Census or hospital finding.
- **The Atlas dashboard, Model Lab, market maps, prices and scenarios.** Not opened here. `tests/` covers their logic.
- **The comparison, scorecard and systems pages.** Not opened here. `tests/` covers which filing and Medicare provider each hospital gets, system payer totals and peer counts. Check the rest by hand, such as trend lines, payer changes, software-version matching and shared links.
- **The static site build and publishing.** See `docs/RELEASE_CHECKLIST.md`. A pass here is not release approval.

## 4. Report

Say which parts ran, on which base and head commit, and paste the last lines. Name anything you didn't check. A skipped step is unverified, not passed.
