# Financial pressure, anomaly review and forecast ranges

## Scope

The calculations in [metrics.js](../../intelligence/metrics.js) run locally on the verified annual files. The existing [Model Lab](../ATLAS.md) separately compares classifiers, regressors and exploratory peer groups. These analyses use different outcomes and eligibility rules. Comparisons must use the same sample.

- Financial projections refer to a New York institutional cost report (ICR) operating certificate. Multiple campuses can share the same filing. Each filing enters the calculation once, including verified certificates outside the present site directory.
- Discharge counts refer to a SPARCS hospital identifier and include repeat stays. The public panel is linked to the current facility roster. Changes in identifiers and incomplete historical coverage can bias comparisons.
- A model origin is the last year of observations allowed in a forecast. Test calculations assume prior annual reports are available at that origin. Release revisions and publication delays mean these are retrospective checks. A result projected from 2024 for 2025 or 2026 remains an estimate even if the calendar year has passed.
- No model input contains a person identifier. A result is unsuitable for evaluating a patient, assigning assistance, identifying misconduct or predicting closure.

## Negative patient service margin

For a verified certificate, margin equals patient service income divided by positive net patient revenue. Other income sources may offset losses. Supplemental payments, revenue reclassification, shared filings, short periods and mergers complicate comparisons.

The target is whether the next annual filing reports a negative patient service margin. Require a valid margin at the forecast origin and the previous year. Exclude missing subsequent margins from scoring. Zero margin counts as a non-event. A gap in the annual sequence breaks eligibility.

The logistic regression uses four features.

1. Margin in the origin year, limited to the range −1 to 1.
2. Margin one year earlier with the same bound.
3. Natural log of net patient revenue in nominal dollars in the origin year.
4. Natural log of the ratio of current to prior revenue, limited to −1 to 1.

At each origin fit only on certificate examples whose outcome years are already known. Standardize each feature by its training mean and population standard deviation. A constant feature uses a divisor of one. Minimize mean binary cross-entropy plus 0.01 times the sum of squared slopes. The intercept is unpenalized. The Newton solver uses up to 40 iterations and stops at a maximum absolute coefficient step below 10⁻⁹. A valid fit requires at least 100 records and ten examples of each outcome.

For interpretation, each standardized feature multiplied by its slope gives an additive contribution to log odds relative to average training features. Sum those values with the intercept and apply the logistic function to obtain the probability. These contributions are conditional model associations and do not show causation.

The baseline uses the historical transition rate among training cases with the same loss status in the origin year. Add one positive and one negative observation to stabilize that rate. Score both models on the same complete cases.

### Historical checks

Score each target year from 2019 through the last observed year using only earlier data. Brier score averages squared probability errors. Lower is better. AUC compares every event and non-event pair and gives half credit for tied probabilities. AUC is unavailable with one outcome class. The five calibration bands include their lower bound and exclude their upper bound, except that the final band includes one. Empty bands have no rate.

The interface flags a model that fails to beat the baseline overall or in the last test year. It also flags a gap above five percentage points between predicted and observed frequency in the last test year, or above ten points in a pooled probability band with at least 20 observations. These review thresholds are design choices. Pooled metrics count every eligible certificate-year equally, with repeated certificates over time.

The December 2026 export produced the following results.

| Test year | Eligible | Scored | Losses | Predicted | Observed | Brier | Baseline | AUC |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 2019 | 180 | 175 | 152 | 84.5% | 86.9% | 0.0720 | 0.0655 | 0.921 |
| 2020 | 175 | 171 | 163 | 86.5% | 95.3% | 0.0373 | 0.0567 | 0.973 |
| 2021 | 172 | 167 | 150 | 93.4% | 89.8% | 0.0652 | 0.0604 | 0.902 |
| 2022 | 168 | 165 | 149 | 90.6% | 90.3% | 0.0545 | 0.0468 | 0.937 |
| 2023 | 165 | 164 | 146 | 89.4% | 89.0% | 0.0660 | 0.0759 | 0.858 |
| 2024 | 164 | 159 | 137 | 89.0% | 86.2% | 0.0828 | 0.0816 | 0.905 |
| Pooled | 1,024 | 1,001 | 897 | 88.9% | 89.6% | 0.0628 | 0.0643 | 0.893 |

The model had higher error than the baseline in four of six years, including 2024. In the 40%–60% probability band the mean prediction was 51.9% and the observed frequency was 20.7% across 29 examples. Treat the estimates as exploratory. The model fit through 2024 uses 2,277 training cases and generates 160 certificate-level estimates for 2025.

## Anomaly review

Compare consecutive reported years. Volume change is the fractional change in all-payer stays with at least 500 baseline stays and at least 11 final stays. Margin change is the final fraction minus the prior fraction. Multiply by 100 for percentage points.

Peer comparisons group by prior annual stays below 5,000, from 5,000 to 14,999, and 15,000 or more. For filings the corresponding revenue cutoffs are $200 million and $1 billion in nominal net patient revenue. Within the same year, remove the focal reporter before calculating the median and median absolute deviation (MAD). Require ten other reporters. Independently compare with the reporter’s last four or five consecutive prior annual changes. A gap ends the historical sequence.

Each robust score equals 0.67448975 times the difference from the reference median divided by MAD. If MAD is at most 10⁻¹² or history is insufficient, the score is unavailable. A review flag requires at least one absolute score of 3.5 or higher and a movement of at least 10% in volume or five percentage points in margin. Flagged observations include decreases and increases. A partial-year warning identifies a recorded opening later than January 1 of the volume baseline year.

These are review rules without significance tests. The 2024 checks flagged 10 of 171 comparable site volumes and 13 of 160 comparable filing margins. Inspect reporting coverage and entity changes before interpreting any movement.

## One-, two- and three-year volume projections

Require at least 500 stays in each of four consecutive years ending at the origin. Historical scoring requires a reportable target count of at least 11, including material declines below 500. For a multi-year target, use that endpoint directly. Intermediate future values never enter the forecast.

For each horizon separately, compare carrying forward the latest count with a damped trend. The trend takes the median of the last three annual log volume ratios, clips it to ±0.10 and multiplies by half the forecast horizon. Multiply the latest count by the exponential of that quantity, then round to whole stays. Choose the method with lower mean absolute error (MAE) on all earlier origin examples with target years through the current origin. Ties favor carry-forward.

Estimate error ranges using the chosen method’s absolute log ratios of actual to predicted stays in those same earlier examples. Use the anomaly review volume bands based on each example’s origin count. Require 60 outcomes in the band or fall back to the pooled history with at least 60 outcomes. Suppress forecasts without adequate calibration history.

For each intended level p, sort n errors and take the one-based rank ceiling of (n + 1) × p. With that value q, multiply the estimate by exp(−q) and exp(q), rounding the lower boundary down and upper boundary up. Score coverage by whether the target lies inside these boundaries, inclusive. The observed coverage is pooled across test sites and years at that horizon. These ranges account for site size and historical volatility in a volume band. They cannot guarantee site-specific coverage. Repeated sites, shared shocks, historical drift and reuse of history for model selection can affect reliability.

| Horizon | Scored site-years | Selected MAE | Carry-forward MAE | Mean signed error | 50% coverage | 80% coverage | 95% coverage |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 year | 1,015 | 812.2 | 812.2 | +149.9 | 43.6% | 72.3% | 90.7% |
| 2 years | 1,019 | 1,149.6 | 1,149.6 | +351.2 | 43.9% | 73.6% | 91.1% |
| 3 years | 1,026 | 1,397.7 | 1,379.0 | +521.5 | 43.9% | 72.5% | 93.0% |

Scores use target years 2019–2024. Positive signed errors indicate overestimation. Every observed coverage rate is below its intended level. All three projections based on 2024 use carry-forward for 166 eligible sites. The interval widths vary across horizons. Check a future release before operational use.

## Reproduction

From the repository root, run the built-in synthetic tests with Node 24.

    node --test tests/js/hospital-intel-metrics.test.js

For the release regression, set the following environment variables in PowerShell. The base is the original December export. The overlay is the additive Pages build containing the public dashboard. Inputs remain local and the test verifies all 16 referenced table hashes before analysis.

    $env:ATLAS_BASE_RELEASE = 'C:\path\to\december\pages'
    $env:ATLAS_OVERLAY = 'C:\path\to\atlas\overlay'
    node --test tests/js/hospital-intel-metrics.test.js

The release checks use the SPARCS payer table and 15 ICR annual tables. Source URLs and filing scope are recorded by the [Atlas assembler](../../census_explorer/atlas.py). Include a fresh untouched evaluation year before promoting any revised estimator.
