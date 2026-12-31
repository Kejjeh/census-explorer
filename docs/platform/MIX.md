# Payer definitions and operating margin

[Explore a certificate](https://kejjeh.github.io/census-explorer/intelligence/#mix?site=1176) · [Builder](../../census_explorer/payer_quality.py) · [Rounded panel](../../intelligence/quality.json) · [Accounts](ACCOUNTS.md) · [Payer reconstruction](PAYERS.md) · [Service margin analysis](EVIDENCE.md)

## What the measure can support

The question is how much revenue depends on commercial coverage and whether that exposure moves with operating performance. A high share can reflect more commercially insured patients, a different mix of services or higher rates. The statewide files do not isolate the contribution of each factor. They also do not identify payer-specific costs, collections or the private fraction of a mixed plan category. Avoid multiplying a margin coefficient by a hypothetical increase in commercial share to size a support package.

Use both definitions. The default broad proxy retains managed care and more observations. Narrow includes only nonprofit indemnity, commercial indemnity and self-insured sources. [New York’s ICR instructions](https://healthweb-back.health.ny.gov/facilities/hospital/rate_setting/instructions/docs/2025-05-27_2024_icr.pdf) include Child Health Plus in Other HMO/PHSP. Commercial arrangements in the same line make excluding it equally consequential. The [2022 FAQ, item 13](https://healthweb-back.health.ny.gov/facilities/hospital/rate_setting/faqs/2022-faqs.htm) documents the transition from optional separate Essential Plan reporting in 2021 to mandatory reporting in 2022. Earlier mixed amounts may include that program. A trend break can reflect coding. No retrospective recoding is assumed.

The slider allocates an assumed fraction of the displayed gap to commercial, starting at 100%. The calculation is `narrow + fraction × (broad − narrow)`. This is local to the illustration. It does not change filters, financing estimates or exports. Both endpoints must be available. These are scenarios, with no claim to mathematically bound the true private share. A defensible adjustment would require a certificate- and period-matched split of mixed charges and allowances, including Child Health Plus. Enrollment, discharges, plan names and selected contract prices cannot substitute for that split.

## Reconciliation and coverage

Each NY institutional cost report (ICR) enters once by operating certificate and year. Use the [15 pinned annual archives](../../config/ny_icr_payers.json), including [2024](https://health.data.ny.gov/d/whw3-ek2d), and the [reviewed warehouse](WAREHOUSE.md). The current site mapping does not establish that a certificate controlled the same campuses or service lines historically. Mergers, partial periods and reporting changes can distort trends. This is a linked cohort and excludes institutions without current matches.

Exhibit 46 group 36 divides each signed amount below by all-payer charges minus payer allowances (`200 − 366`). The [payer checks](PAYERS.md) tie the source subtotals through shared adjustments, assistance and bad debt to the independent net revenue figure before any share is released. Proportional allocation of shared adjustments is an assumption. The component graphic preserves signed percentages and leaves blank lines unavailable. Sparse amounts contribute only inside reconciled subtotals. Bars start at zero. Read the numerical label for a negative amount.

| Published group | Charges less allowances | Commercial treatment |
|---|---|---|
| Nonprofit indemnity | 303 − 203 | Both |
| Commercial indemnity | 304 − 350 | Both |
| Self-insured | 308 − 353 | Both |
| Other HMO/PHSP | 307 − 352 | Broad only |
| Medicare, managed Medicare | 301 − 202, 305 − 351 | Excluded |
| Medicaid, managed Medicaid | 302 − 204, 306 − 209 | Excluded |
| Essential Plan | 315 − 367, 316 − 368, 317 − 369 | Excluded when separate |
| Workers’ compensation, no-fault | 309 − 212, 310 − 213 | Excluded |
| Uninsured / self-pay | 311 − 215 | Excluded |
| Government, charity and courtesy | 312 − 354, 313 − 355, 314 − 206 | Excluded |

Line 305 has inconsistent dictionary wording. The service-level fields and paired allowance support Medicare managed care. See [mapping rationale](PAYERS.md). This classification does not change either commercial numerator. Signed components need not each be positive, although aggregate allocations must pass range checks. In 2024 ten of the 121 eligible filings have at least one reported negative component.

| Coverage | 2010–24 filings | 2024 certificates |
|---|---:|---:|
| Linked ICR | 1,883 | 127 |
| Broad | 1,812 | 121 |
| Narrow and broad | 1,711 | 105 |
| Broad only | 101 | 16 |
| Inpatient payer share | 1,543 | 100 |

Five of the six failed 2024 allocations have scope differences and one fails the range checks. A missing narrow numerator is never assigned a zero estimate. The annual CSV includes both definitions, Medicare, Medicaid, inpatient volume share and review reasons. Gaps remain blank. The chart never connects across missing observations. The 10 percentage point flags identify a large definition gap or a change between consecutive filings in either share. They use displayed basis points and have no statistical interpretation. The panel also flags changing narrow coverage, missing reconciliation, negative 2024 components and the 2021–22 reporting transition.

## Matched comparisons

Among the same 105 certificates in 2024, narrow and broad medians are 23.01% and 34.24%. The median within-certificate gap is 9.44 percentage points. Forty-eight differ by at least ten points. These statistics use unrounded shares. The median gap differs from the difference of the two medians.

[SPARCS volume](COMMERCIAL.md) counts inpatient discharges with a primary payer of Blue Cross/Blue Shield or Private Health Insurance. Require publicly reportable commercial and total counts at every currently linked site, at least 500 total stays per certificate-year, positive net revenue and available service margin. Count stays, including repeat admissions. The match uses year labels and can combine different underlying service periods.

Eighty 2024 certificates support both revenue definitions and volume. Pearson correlations between revenue share and inpatient volume share are 0.4025 narrow and 0.6543 broad. Spearman rank correlations are 0.4180 narrow and 0.6620 broad. Stronger co-movement for broad does not establish calibration. All-service revenue and inpatient stays differ by design.

## Operating margin

Define operating revenue as net patient revenue plus other operating income. Require positive revenue, 365 or 366 inclusive days and the exact identity `revenue − expense = operating result`. Divide the result by revenue. This outcome can include support and other operating income. The [service margin analysis](EVIDENCE.md) uses a different denominator and outcome.

Fit separate unweighted regressions for the two unrounded shares on identical complete-case observations. Use at least two qualifying filings per certificate in each window, certificate intercepts, common year effects, CR1 standard errors clustered by certificate and Student t intervals with clusters minus one degrees of freedom. The shorter window starts with mandatory Essential Plan separation. It is a sensitivity check with substantial uncertainty.

| Years | Filings / certificates | Share | Margin difference per +10 percentage points | 95% interval |
|---|---:|---|---:|---:|
| 2010–24 | 1,690 / 126 | Narrow | +0.40 pp | −0.46 to +1.26 pp |
| 2010–24 | 1,690 / 126 | Broad | +0.43 pp | −0.79 to +1.65 pp |
| 2022–24 | 317 / 109 | Narrow | −1.23 pp | −4.99 to +2.52 pp |
| 2022–24 | 317 / 109 | Broad | −1.18 pp | −5.93 to +3.58 pp |

All four intervals include zero. The evidence leaves the direction unresolved. Operating income can itself respond to financial strain. Time-varying costs, ownership, service mix and coding can move both series. Certificate clustering does not capture dependence across separately reporting members of the same system. These results cannot identify the effect of renegotiating contracts, adding patients or withdrawing funding.

## Reproduce and review

Build [history](ACCOUNTS.md) first. Use Python 3.13, the pinned evidence dependencies and fresh external output paths. The builder reads the warehouse without writes and checks the reviewed release, archive digests, payer panel, SPARCS source, account coverage and published 2024 payer summary. Keep unrounded files, source archives and the warehouse private.

```sh
python -m pip install -r requirements-evidence.txt
python -B -m census_explorer.payer_revenue "$WAREHOUSE" "$ICR" ../work/unrounded.json
python -B -m census_explorer.payer_quality "$WAREHOUSE" "$ICR" intelligence/history.json ../work/quality.json
ATLAS_UNROUNDED_PANEL=../work/unrounded.json python -B -m unittest tests.test_payer_quality
node --test tests/js/hospital-intel-mix.test.js
```

The optional independent estimator removes certificate and year means iteratively, then recomputes residual scores and clustered intervals. Without the external panel that test skips. Offline checks also cover component partitions, signed values, missingness, publication parity and every linked certificate in both display modes.

Release `hospitals-20261212T234725+0000` produced a 69,803-byte LF-terminated UTF-8 summary with SHA-256 `fe1482e242404145aa20f05b6d1a82972fdbbcc475c0befb95c2f98b2dfd5fa6`. The history digest is embedded. A replacement requires a fresh account audit, source review and matched regression checks before updating published summaries and loader hashes together. Revert the integrated release to restore the previous assets.

`quality.history[certificate]` rows contain year, narrow, broad, Medicaid, Medicare and inpatient share. All shares are integer basis points or null. `detail` follows `columns`. `signed` and `excluded` record 2024 checks. `matched` contains equal-weight unrounded-sample diagnostics with rounded results. The browser verifies release compatibility and cross-checks each available 2024 payer row.
