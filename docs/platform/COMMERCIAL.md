# Commercial mix and patient service margin

## Question and measures

A negotiated price increase affects income through the share of net patient service revenue subject to that contract. For example, 5% higher commercial payment on a 25% revenue base raises total net patient revenue by 1.25% with activity and other rates unchanged. On $100 million that is $1.25 million. The [scenario calculator](SCENARIOS.md) holds costs unchanged for a pure price change.

Commercial discharge share measures a different quantity. Divide SPARCS inpatient discharges with a commercial primary payer by all reported discharges, including repeated stays. Aggregate across every currently linked site by certificate and year before dividing. The financial outcome is the verified NY ICR patient service result divided by net patient service revenue for the whole certificate, including outpatient services. The CMS panel is separate.

## December release findings

Each estimate is the difference in patient service margin, in percentage points, associated with a ten percentage point difference in commercial discharge share. Cross-sections receive equal weight per certificate.

| Comparison | Observations | Estimated difference | 95% interval |
|---|---:|---:|---:|
| 2024 | 100 | +1.09 | −2.67 to +4.84 |
| 2024 with log discharge count | 100 | +1.72 | −2.44 to +5.88 |
| 2024, single-site certificates | 77 | +2.31 | −2.74 to +7.35 |
| Annual changes, 2010–24 | 1,408 pairs across 112 certificates | −0.73 | −2.43 to +0.98 |

The 2024 Pearson correlation is 0.0623, Spearman correlation 0.1287 and unadjusted R² 0.00388. Annual correlations vary from −0.229 in 2010 to +0.290 in 2021. Changes within certificates provide little evidence of a stable positive association. This analysis cannot identify the causal return to changing payer mix, nor the effect of actual negotiated prices.

## Reproduction

Run `python -B -m census_explorer.commercial_mix /path/to/warehouse/atlas.duckdb` with the [analytics environment](../../requirements-analytics.txt). Run `python -B -m unittest tests.test_commercial_mix` for a synthetic check of scope, weighting and missingness. Separate SQL aggregation using a directory-first left join and DuckDB's regression functions reproduced the 100 observations, correlation and slope.

Require at least 500 total discharges, complete observed counts from every currently linked PFI and a verified filing with positive revenue. Never infer withheld commercial counts by subtraction. In 2024 the analysis includes 100 of 127 currently linked verified certificates. The full series has 1,543 certificate-years. Requiring complete coverage may systematically exclude small or changing hospitals. Current links may be historically inaccurate.

Cross-sectional ordinary least squares uses HC3 standard errors. The change model differences consecutive years within certificate and controls for the change in log volume and common year effects. The interval uses CR1 standard errors clustered by certificate and a Student t critical value with 111 degrees of freedom. Confidence intervals describe model uncertainty conditional on assumptions. They omit historical linkage and classification error and any dependence across certificates under common ownership. Annual comparisons are exploratory. Case mix, negotiated prices, costs, subsidies, Medicaid payment classifications and hospital ownership can all influence the relationship.
