# Executive briefing

Choose a hospital, then open the briefing tab. The page builds a hospital-specific summary from the already verified release. Downloads run entirely in the browser. No workbook, slide deck or patient data is sent to a document service.

The page, workbook Guide and second slide name the [2024 commercial definition](PAYERS.md) and show estimated revenue share for the whole certificate. The Filings worksheet includes the selected 2024 estimate as a numeric fraction. Earlier rows are deliberately blank in this column. A missing selected breakdown stays unavailable even when a different definition can be computed. The optional scenario can use manual or illustrative shares. Its output and assumptions identify the actual basis separately. A direct visit to the briefing after changing the global selection refreshes any calibrated one-period scenario while preserving overrides.

## Outputs

- **Print / PDF** opens the browser’s print dialog. The compact print stylesheet hides application controls and preserves the filing scope, caveats and source links.
- **Download PowerPoint** creates a widescreen, editable four-slide deck. It covers hospital activity, patient service finances, estimated discharge ranges and a review page. The annual bars use a zero reference and retain gaps for unreported years.
- **Download Excel** creates a filterable workbook with a guide, annual site observations, annual certificate filings, forecast intervals, an experimental filing estimate and historical checks. The optional Scenario worksheet records the hypothetical result and its parameters for that site. It only appears after running a scenario in the current tab. PFI and certificate fields are text, including leading zeroes. Numbers remain numeric and missing observations leave empty cells.

## Interpretation

1. Hospital stays count discharges under the selected PFI. Medicaid is the primary payer. The brief consumes the masked series and withholds unavailable, small and protected counts. A displayed change can be smaller than 11 because it is the difference of two reportable observations.
2. ICR amounts are nominal dollars for one filing certificate per year. The current link is a lookup and does not guarantee the same historical footprint. A multi-campus filing is presented once. Changes in classification and ownership may affect comparisons. Patient service margin divides the filing’s patient service result by positive net patient service revenue. It excludes other income.
3. The 2025–27 figures are research estimates from the 2024 origin. The displayed 80% intervals are nominal. Their historical coverage reflects all eligible scored site forecasts at the corresponding horizon. The workbook carries the additional levels and test counts. Historical findings may not hold in future years.
4. The financial indicator concerns a negative patient service margin in the next filing. It cannot establish insolvency, closure or funding need. Review the validation figures and caveats before use.
5. A scenario shown in the briefing is hypothetical. Consult its assumptions before using it. Shared links do not transfer browser scenario state.

## Reproduction and checks

Run from the repository root with Node 24.

```sh
node --test tests/js/hospital-intel-brief.test.js
```

The synthetic tests exercise scope, unavailable observations, annual differences, XML escaping, literal text cells, ZIP headers, internal package links, editable slides and scenario separation. `intelligence/brief-files.js` writes the two macro-free Office packages. `intelligence/brief.js` builds all outputs from one selected-site snapshot. Keep the annual display window and source dates aligned if the release changes.

For the December 2026 release, the offline integration check opened the verified dashboard metadata and local tables with the same source loader, rendered all 218 site summaries and built both Office formats. For PFIs 37, 1169 and 1176, the check parsed package XML, validated ZIP integrity and resolved each internal relationship. The files reopened and saved with openpyxl 3.1.5 and python-pptx 1.0.2. Shapes fit within the slide canvas. PFI 1176’s workbook reproduced 14,411 stays, 8,368 Medicaid stays and the unrounded fraction. PFI 37 had no verified filing and retained blank values. These are structural and numerical checks. Desktop Office rendering and physical print pagination depend on the viewer.
