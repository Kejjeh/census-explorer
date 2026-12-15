# Model evidence · Phase 14

[Open Model evidence](https://kejjeh.github.io/census-explorer/intelligence/#evidence?site=1176) · [Builder](../../census_explorer/evidence.py) · [Published summary](../../intelligence/evidence.json) · [Original outcomes](MODELS.md)

**Decision** — Keep all challengers in retrospective review. Publish comparisons and observed shifts only. No hospital receives a new risk score. A negative service result can coexist with positive operating or total income. These checks cannot establish insolvency, predict closure or identify the impact of a contract.

## Rebuild and rollback

Use a dedicated CPython 3.13 environment. Install the pinned optional dependencies explicitly. The two builders and tests read local inputs and do not retrieve files. Start with the [reviewed warehouse](WAREHOUSE.md) and the 15 [pinned NY audited ICR archives](../../config/ny_icr_payers.json) in a private directory. Use an empty destination for each run. The payer file contains unrounded financial records and must remain outside the repository.

```sh
python -m pip install -r requirements-evidence.txt
python -B -m census_explorer.payer_revenue ../work/lake2/atlas.duckdb ../work/icr-annual ../work/payers-new.json
python -B -m census_explorer.evidence ../work/lake2/atlas.duckdb ../work/payers-new.json ../work/evidence-new.json
python -B -m unittest discover -s tests -p test_evidence.py
node --test tests/js/hospital-evidence.test.js
```

For release `hospitals-20261212T234725+0000`, the December 2026 audit reproduced a 13,585-byte LF-terminated file with SHA-256 `4ee982cf5c723681b78687fad75d4909e5059e4cd08b157ebf69842b63ddf856` using the archived extraction and a fresh local run over all 15 archives. The current build requires that reviewed input set. The source block hashes sorted annual source identifiers, release IDs and finance artifact digests, sorted valid panel tuples, sorted unrounded payer rows, and the parsed archive pin file. Each digest uses compact JSON, sorted object keys and UTF-8. The [payer extraction](PAYERS.md) independently checks every archive digest, annual filename, charge subtotal, deduction bridge and net revenue match.

Reconcile all differences before changing `PINS_REVIEWED`. Retain the warehouse manifest, archive checksums and private build logs. Record the next training and test periods, new eligibility counts and independent checks here. Refresh the input pins, regenerate and review only the summary, then update the loader digest, tests and asset versions together. A changed summary can reflect a different numerical environment. Investigate before accepting a new digest. Revert the integrated release commit to restore the prior site and hashes. The model builder never updates Pages.

The stdlib tests verify published denominators, annual reconciliation, summary shape and digest. Numerical tests require the optional environment. They check known slopes, rank deficiency, missing years, event timing, calibration ranks and identical fits after hiding all test labels. JavaScript tests exercise missing and mismatched releases, model switching and history eligibility. Independent release checks used consecutive-year SQL joins, alternating removal of certificate and year means, clustered residual scores, normal-equation forecasts, transition scores and a separate survival calculation.

## Commercial revenue and margin

The ICR panel has 2,721 unique annual institutional filings for 2010–24. Service margin equals patient service result divided by positive net patient revenue. Require the result to equal net revenue less expense. There are 2,703 valid margins. Count each NY operating certificate once per year even when multiple current sites share it. The unit is the whole filing. It can change through mergers or scope changes.

The commercial analysis covers 1,883 filings linked to the current directory, 1,812 with usable allocations, of which 101 show only the mixed definition. Require an identifiable core category for both estimates. An absent category stays missing. Both models use 1,711 observations across 127 certificates. This selected population differs from the broader prediction sample.

For each definition, regress service margin on estimated commercial share, a dummy for each certificate and indicators for all years except 2010. Give each filing equal weight. Check rank and positive residual degrees of freedom. Form cluster scores by summing each certificate’s residual times the share row of the least squares projection. The CR1 variance sums the squared scores and multiplies by `G/(G−1) × (N−1)/(N−K)` with G certificates, N observations and K independent design columns. Use a two-sided 95% interval with G−1 Student t degrees of freedom. See [Cameron and Miller](https://cameron.econ.ucdavis.edu/research/Cameron_Miller_JHR_2015_February.pdf).

| Share definition | Margin difference per +10 percentage points | Clustered 95% interval |
|---|---:|---:|
| Core | −0.32 pp | −1.93 to +1.28 pp |
| Core plus HMO/PHSP Other | +0.22 pp | −1.80 to +2.24 pp |

The [2024 cross-section](PAYERS.md) reported +3.76 points for core share. Comparing different hospitals in one year can pick up persistent differences between systems or markets. The two-way model examines changes within certificates after common annual shifts. Both intervals include zero. Selection into current links, common ownership across certificates, changes in reporting, unmeasured costs and denominator dependence remain concerns. This is a descriptive association.

## Rolling evaluation

The event is a decline of **at least five percentage points** in next-year patient service margin. A numerical tolerance of 10⁻¹² handles exact differences. This design threshold does not define financial distress. The other target is the next-year margin level. Use the latest margin, its one-year lag, log of current nominal net patient revenue and log revenue growth clipped to ±1. A gap breaks eligibility. Fit only on examples with an observed outcome strictly before the test year. Test in chronological order without retuning. Reports are treated as available after their service year. Publication delays, later revisions and changes in reporting scope make this a retrospective exercise.

| Test year | Training examples | Eligible | Scored | Declines |
|---|---:|---:|---:|---:|
| 2019 | 1,276 | 180 | 175 | 46 |
| 2020 | 1,451 | 175 | 171 | 131 |
| 2021 | 1,622 | 172 | 167 | 13 |
| 2022 | 1,789 | 168 | 165 | 64 |
| 2023 | 1,954 | 165 | 164 | 38 |
| 2024 | 2,118 | 164 | 159 | 32 |

The comparison covers 324 events among 1,001 scored examples across 177 certificates. Outcomes for 23 eligible examples were missing. Attrition could be informative. Repeated certificate histories are available by design. This does not test transport to unseen facilities.

- Use the historical frequency of a decline conditional on current negative margin as the reference. Add one event and one non-event per stratum.
- Fit ridge logistic regression with `C = 1/(0.02 × training count)`. Standardize using training moments only for this fit and 50-nearest-neighbor classification.
- Use a depth-three decision tree with at least 35 rows per leaf, a 150-tree random forest with maximum depth five and at least 15 per leaf, and 60 gradient boosting stages with learning rate 0.05, depth two and at least 20 per leaf. Use seed 1419. Average these three and the preceding two models equally for the blend.
- Use a two-level beta-binomial comparator with training event frequency p and fixed prior strength 10. A certificate with s events among n earlier outcomes gets `(s + 10p)/(n + 10)`. This is plug-in partial pooling with a design choice for shrinkage strength. It does not estimate the full posterior uncertainty.
- For the 2024 tree, enumerate all 16 feature subsets against every training example. Average the probability after replacing included features with the test example’s values. For each feature, weight marginal contributions by `1 / [4 × choose(3, subset size)]`. Verify that the training reference plus all four contributions reconstructs every prediction within 10⁻¹⁰. Report mean absolute changes for scored cases only. These interventional [Shapley values](https://arxiv.org/abs/1705.07874) can evaluate unrealistic combinations of correlated features.

Brier score averages squared probability errors. AUC compares all event and non-event pairs with half weight for ties. Five calibration bands have inclusive lower bounds and exclusive upper bounds except at 100%. For paired loss differences, sample whole certificates with replacement 2,000 times using seed 1419. Divide each draw’s total loss difference by its sampled observation count. Report the 2.5th and 97.5th percentiles. These intervals are conditional on fitted predictions and observed years. They exclude model refitting, common year shocks, system clustering and multiplicity adjustments. Use them for exploratory comparisons.

Logistic regression improved pooled Brier from 0.234902 to 0.226831. Its pooled AUC was 0.501. Annual AUC ranged from 0.472 to 0.657. Rolling prevalence and sharp shifts across years can produce misleading pooled rankings. In 2020 the mean prediction was 20.4%, far below 131/171 observed declines. Even the lowest pooled probability band averaged 17.5% predicted against 35.8% observed. Retain annual views, subgroup checks and a future untouched validation window before considering any operational use.

## Interval monitoring

For each target year, hold out the two most recent completed outcome years for calibration. Fit least squares with intercept on earlier examples. Use the absolute calibration errors at one-based rank `ceil((n+1) × coverage)` for symmetric 80% and 95% ranges. Compare mean absolute error against carrying forward the last margin. Report untruncated full widths, hits by test year and by origin-year nominal revenue below or at least $250 million. The threshold is a descriptive split. [Split conformal coverage](https://arxiv.org/abs/2107.07511) relies on exchangeability that repeated filings and shocks may violate.

Linear errors averaged 8.61 points versus 9.26 for carry-forward, with a paired difference interval of −0.89 to −0.43 points. In 2024 linear error was worse at 8.62 versus 8.37. Coverage was 743/1,001 and 932/1,001. In 2020 only 55/171 outcomes landed in the nominal 80% range. The ranges remain retrospective diagnostics.

## Persistence and shifts

Start the Kaplan–Meier cohort with 138 valid certificates above −10% margin in 2010. Record the second consecutive annual margin at or below −10% as the event. Right-censor at the last observation before the first gap or at the end of 2024. Process events before censoring within a year. Multiply one minus each annual event fraction in the remaining risk set. Use pointwise log-minus-log Greenwood intervals where defined. There were 88 events, 15 earlier censorings and 35 final censorings. Estimated event-free probability was 30.34% (95% interval 22.44% to 38.61%). A gap may reflect consolidation or financial strain. Independent censoring is uncertain.

For each of 159 certificates with at least six consecutive valid margins through 2024, choose the single split that maximizes the reduction in within-segment squared error. Require at least three years on each side and break ties in favor of the earliest year. Show a split only if absolute mean change reaches five points and squared error falls by at least half. There were 83 such histories. `null` indicates no qualifying split. A missing certificate indicates insufficient history. These descriptive thresholds were chosen for review. They provide no significance test or causal evidence. A trend, coding change or common external shock may trigger the same pattern.
