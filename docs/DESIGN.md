# Design principles

How the pages should read and behave. The full contract for Census Explorer is the README's "What the interface insists on"; the tested browser journeys are in [acceptance](ACCEPTANCE.md).

Lines marked **(inferred)** were read from the code, not from anything the owner wrote. Owner: correct or delete them.

## Principles

1. **Say the reason next to the gap.** "No data" comes with why. An empty search says what this build can find.
2. **Unknowns sort last in both directions.** They are not small values.
3. **Never shorten a period.** It is "2019-2023 ACS" everywhere.
4. **Two sources, two dates.** Each source states its own date. The page does not blend them.
5. **Uncertainty is visible.** A margin of error sits beside its estimate. Three problems get three statements, not one score.
6. **A map shows only what its filter says.** A hospital whose published point falls outside its listed county is listed with the reason, not drawn.
7. **A change replaces everything it affects,** and only the newest load may change the screen.
8. **Codes stay in the details,** and travel with every export.
9. **Test data looks like test data.** A banner, a heading and the file name all say so.
10. **Optional layers stay off until asked for.** Turning one off leaves the page as it was.
11. **Heavy work waits.** The first view loads only what it needs.

## Keyboard, phones and print

- Everything works from the keyboard at 390 px, and focus is never lost to the page body.
- The Census table is one tab stop, and arrow keys move between rows. The hospital directory has one button for each row.
- The table holds every value the map shows.
- Shape as well as colour tells a hospital from an extension site.
- A brief prints without cutting an element in half. **(inferred)**

## Always

- Plain HTML, CSS and JavaScript. No framework and no new dependency without asking.
- Same-origin files only. A page asks another site for data only when the reader presses a button for it.
- After editing a file in `intelligence/`, update its stamp: a script or style sheet has a `?v=` in `intelligence/index.html`; a pinned data file has its pin in `release.js` (`NY-hospital-payers.json`: in `payers.js`), and the script holding the pin then needs its own new `?v=`. See the [development guide](platform/DEVELOPMENT.md).
- A published copy computes no Census figure. It draws what the build wrote.
