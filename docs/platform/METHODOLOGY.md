# Analytical methodology

## Scope and identification

Match facilities by verified identifiers. Aggregate money at the filing grain and discharges at the site grain. Do not attribute an entire multi-site financial filing to an individual campus. Show coverage, missing values, partial openings and changes in reporting scope. Treat DPT and other classification changes as comparability risks.

## Validation design

Use strictly earlier outcomes for prediction, including preprocessing, feature selection and calibration. Compare all methods on the same eligible observations against simple baselines. Use MAE in stays, signed bias and empirical interval coverage for volume. Use Brier score, calibration and event counts alongside discrimination for binary outcomes. Missing target years cannot serve as negative outcomes. The existing 2024 tests are retrospective and have already been examined. Use a later release for prospective evaluation.

The existing all-payer test scored 161 sites. Carry-forward MAE was 604.55 stays. The logistic model assigned 30.6% mean probability of a decline of at least 5%, observed at 5.6%. Avoid operational risk labels based only on model rank. Financial pressure proxies must describe the measured endpoint. Losses alone cannot identify insolvency, closure or an assistance requirement.

## Market and simulation design

Paired ZIP effects hold prior share fixed at final area volume, round once and balance the share residual. Changes in shares do not identify transfers by individual patients. Flag suppression and missing coverage when measuring concentration. Separate demand, supply, reimbursement and fixed and variable cost assumptions. Preserve unmet volume under capacity constraints. Conditional simulation ranges reflect specified inputs and model choices.

[Earlier methods](../ATLAS.md) describe the original Atlas and Model Lab.

## Detailed methods and evidence

- [Release normalization and privacy](WAREHOUSE.md) and [CMS reporting periods](CMS_HISTORY.md) define analytical units.
- [Filing risk, robust change flags and prediction intervals](MODELS.md) includes the eligibility rules, year-level calibration, baseline comparisons and historical coverage.
- [Origin markets](MARKETS.md) covers payer definitions, paired effects, geographic precision, overlap and uncertainty in concentration.
- [Scenario assumptions](SCENARIOS.md) detail the financial ledger, 2,000 simulated draws, competitive allocation and unallocated stays.
- [Executive outputs](BRIEF.md) record what goes into a brief. See [independent checks](VALIDATION.md) before making claims from the results.

## Extension protocol

Resolve overall income within the same filing first. A CMS minus ICR difference is a question to investigate, never a funding amount. Annotate positive support embedded in net revenue separately from other revenue. Preserve offsets and signed assessments. Do not treat authorized grants as cash received. Avoid adding pool lines a second time. For costs, use ratios of totals only with the corresponding expense or revenue base. Separate hospital scope, fiscal year and payer definition on charts. Normalize baskets only over matched services. Price is not negotiated leverage or realized collection. Label denominator changes, hypotheses and retrospective model evidence. Do not estimate causal responses from descriptive trends. Reconcile repeated simulation draws to the deterministic scenario definition. Bound and test inversion, including zero-exposure cases.

## Released methods for phases 10–19

- [Reconciled accounts and cost comparisons](ACCOUNTS.md) distinguish patient service income, operating income and net income. Compare providers only with a common scope and period.
- [Funding](FUNDING.md) separates amounts inside revenue, possible overlapping disclosures, announced project limits and schedules per eligible service.
- [Prices](PRICE_BENCHMARKS.md) distinguishes provider claims from commercial case prices and contract reference amounts.
- [Model review](EVIDENCE.md) contains exact event definitions, training windows, fixed effects, shrunk estimates, Shapley calculations, survival rules and forecast evaluation.
- [Markets](MARKETS.md) and [five-year planning](PROJECTION.md) describe the assumptions, eligibility constraints, sensitivity and uncertainty in the scenarios.
- [Dashboard and research](STUDIO.md) describes the linked cohorts, export contract, query interpretation and additional unadjusted operating-margin sensitivity analysis. Check [evidence and limitations](VALIDATION.md) before any reuse.

## Hospital support and commercial estimates

Use [historical accounts](HISTORY.md), [payer sensitivity and clustered regressions](MIX.md), [contract units](CONTRACTS.md) and [audit evidence](DISCLOSURES.md) together. See [Sustainability](SUSTAINABILITY.md) for definitions, annual dollar bridge, budget equations and the limits of causal interpretation. [Observed results](SUPPORT_RESULTS.md) compare the same 23 disclosures at each withdrawal fraction. The 2024 service, operating and total-income outcomes have different denominators and interpretations.
