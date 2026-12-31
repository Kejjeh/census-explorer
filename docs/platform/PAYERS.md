# Commercial revenue estimates and hospital prices

[Finances](https://kejjeh.github.io/census-explorer/intelligence/#finance?site=1176) reports a filing-level payer mix and a separate facility-level benchmark. [Scenarios](https://kejjeh.github.io/census-explorer/intelligence/#scenarios?site=1176), [Five-year plan](PROJECTION.md) and the [briefing](BRIEF.md) use the same commercial selection. Broad commercial proxy is the default. Selecting Narrow commercial switches each calibrated exercise to the narrower exposure. Manually changing any payer share freezes all three weights for that exercise and site until restored. The published prices describe specific facility, plan and service combinations. Neither the share selector nor a modeled change rewrites them.

The default tests a price change on the entire non-Medicare, non-Medicaid HMO/PHSP Other category together with the narrow share. It retains more filings and captures managed care that narrow can miss. It can overstate private exposure. Narrow may understate it. Neither identifies the actual private split. No adjusted point estimate is used. A 10 percentage point or larger gap between definitions triggers a sensitivity prompt. The cutoff is descriptive and has no statistical significance interpretation. Inpatient discharge share uses the primary payer categories Private Health Insurance and Blue Cross/Blue Shield. It never replaces the revenue weights.

## Reconstructing patient revenue

The [audited 2024 NY ICR](https://health.data.ny.gov/d/whw3-ek2d), annual data dictionary and [NYS instructions](https://healthweb-back.health.ny.gov/facilities/hospital/rate_setting/instructions/docs/2025-05-27_2024_icr.pdf) inform the estimates. See pages 38–39 and 56–59. Take one uniquely verified certificate, including all services. Match the full annual report filename to the existing warehouse. For Exhibit 46 group 36 use these gross and payer-specific allowance field pairs.

| Group | Gross less allowance |
|---|---|
| Nonprofit indemnity | 303 − 203 |
| Commercial indemnity | 304 − 350 |
| Self-insured | 308 − 353 |
| HMO/PHSP Other | 307 − 352 |
| Medicaid | (302 − 204) + (306 − 209) |
| Medicare | (301 − 202) + (305 − 351) |

Use the first three categories for Narrow commercial (internal key `core`). Broad commercial proxy (`expanded`) adds HMO/PHSP Other. That mixed category can include Child Health Plus. Neither approach identifies every employer plan or the exact amount collected. Leave Essential Plan, workers compensation, no-fault, self-pay and other sources outside these three rate shocks. Managed-care payments may incorporate public supplemental funding. Group 36 field 305 has a contradictory summary label in the NY dictionary. The explicit HMO Medicare field in service groups 47–51, paired deduction 351, and distinct HMO Medicaid fields 306 and 209 support this mapping. The commercial estimate does not use 305 in its numerator.

Divide by all-payer charges less all payer-specific allowances (200 − 366). Reconcile 301–317 to 330 and 200, allowances to 366, and field 249 plus bad debt 289 plus applicable financial assistance 395 to total deductions 290. Require gross less total deductions to equal 300 and the filing's independently sourced net revenue. Sparse components contribute only within reconciled subtotals. The calculator applies the resulting shares to final net revenue. This assumes that the remaining signed adjustments are allocated proportionally. Payer-specific bad debts, assessments and pool distributions can violate this assumption. An exact commercial share of collected cash is unavailable.

## Findings and limitations

The denominator is 127 currently linked, verified 2024 reporting certificates. Five filings failed the scope checks and one failed the allocation checks. Among 121 usable breakdowns, 105 identify core payer charges. In 16 other filings, the mixed definition is the only commercial approximation shown. For those 16, choosing narrow displays an unavailable estimate and switches unedited simulations to explicitly illustrative shares. The six unreconciled certificates use illustrative defaults under either choice. Do not treat an absent core category as an observed zero. Multiple sites can share one filing. Never sum financial results at site grain.

The following comparison uses the same 105 certificates for both 2024 estimates. The default broad display includes all 121 usable breakdowns. Its reference median uses those 121 filings. Recomputing the correlation on that larger group answers a different question.

| Measure | 2024 correlation with patient service margin | Margin difference per 10 points of share, 95% interval | Annual changes, 95% interval |
|---|---:|---:|---:|
| Narrow | 0.2754 | +3.76 pp (+0.83 to +6.70) | −0.70 pp (−1.86 to +0.45) |
| Broad | 0.2078 | +2.60 pp (−0.06 to +5.25) | −0.74 pp (−2.36 to +0.88) |

Cross-sectional ordinary least squares uses equal certificate weights and HC3 standard errors. Annual changes difference 1,547 consecutive filing pairs across 125 certificates in 2010–24, control for common year effects and cluster CR1 errors by certificate. Intervals use Student t quantiles. Estimates use unrounded measures. In a matched 2024 subset of 80 certificates, Pearson correlations were 0.062 for inpatient commercial discharge share, 0.243 for core revenue and 0.104 for expanded revenue. See the [discharge analysis](COMMERCIAL.md). As a sensitivity check, removing one certificate at a time left the core slope between +3.11 and +4.18 points. Spearman correlations were 0.227 for core and 0.152 for expanded. Case mix, location, costs, reporting practices, common ownership, payer coding changes and selection into complete data may explain differences. The results are descriptive. Do not interpret the slope as the effect of gaining a commercial patient.

## Negotiated prices

The [NYC Health + Hospitals files](https://www.nychealthandhospitals.org/paying-for-your-health-care/facility-charges/) are CMS v3 tall CSVs updated September 5, 2026 with a May 1 as-of date. Link by reviewed location to PFI and confirm certificate. Preserve separate locations for Jacobi and North Central Bronx. Use a fixed basket of ten inpatient APR-DRG severity 1 codes and six exact employer group or exchange plan labels. Restrict to unmodified facility case rates with positive dollar amounts. Exclude percentages, algorithms, invalid amounts and conflicting duplicates. Identical prices for the same key collapse. The 11 facilities contribute 660 rates from 19,265,654 input records. Prices are in cents in the reviewed package. The comparison median equally weights locations for a fixed plan and code.

[Hospital file URLs](../../config/ny_rate_sources.json) include the [SBH publisher](https://pricetransparency.healthcare/sbhny/charges/) whose CSV returned HTTP 403 during review. SBH has no verified price in this release. Its financial estimate is available separately. Stony Brook uses the three existing Atlas price sources from June 2026. Intersect exact commercial plan names. On request, check each file digest. Match the exact MS-DRG inpatient or CPT outpatient code, facility class and no modifier, retaining one distinct positive dollar value when no formula or percentage is present. Plan labels alone do not ensure comparable benefits. Do not compare different coding systems, apply peer amounts to an uncovered hospital, or link 2026 prices to 2024 income as a causal explanation.

## Reproduce

Use the [warehouse build](WAREHOUSE.md) and pinned analytics environment. Keep inputs and generated work files outside the checkout. Provide the archived ICR directory with the 15 annual ZIPs named in [the inventory](../../config/ny_icr_payers.json). Only the explicit fetch step downloads hospital files, approximately 6.43 GB. Source refreshes fail closed when checks change.

```sh
python -B -m census_explorer.payer_revenue "$WAREHOUSE" "$ICR" ../work/payers.json --metrics ../work/mix.json
python -B -m tests.verify_payers "$ICR" "$WAREHOUSE" ../work/payers.json
python -B -m census_explorer.rate_review --fetch --metrics ../work/mix.json --out ../work/NY-hospital-payers.json
python -B -m unittest tests.test_payer_revenue
node --test tests/js/hospital-intel-payers.test.js tests/js/hospital-intel-scenarios.test.js tests/js/hospital-intel-projection.test.js tests/js/hospital-intel-brief.test.js
node tests/verify_payer_ui.cjs "$SITE" "$OVERLAY"
python -B -m tests.verify_platform --site "$SITE" --hcris "$HCRIS" --out ../work/payer-audit
```

The published summary stores the release identifier, four rounded shares in basis points per certificate (core, expanded, Medicaid, Medicare), and negotiated prices indexed by site, code and plan. The browser checks its SHA-256 before applying it. Views that use payer mix retrieve the summary on demand. Source evidence includes [state archive pins](../../config/ny_icr_payers.json), [price checks](../../config/ny_rate_checks.json) and the [initial complete price review](https://github.com/Kejjeh/census-explorer/actions/runs/49155317656). Keep row-level filings and source archives private. A release change requires a fresh audit.
