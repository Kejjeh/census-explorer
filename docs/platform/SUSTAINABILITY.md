# Hospital sustainability and commercial coverage

## Plan and pre-implementation checkpoint · 13 December 2026

Question from the owner: which New York hospitals could cover ongoing activity without extraordinary support, what changes would close a shortfall, and what annual support might be required? Start with the [existing release](HANDOFF.md). Source parent 61679ec, Pages parent be1c3d6. Preserve the live Atlas, scope decisions and approved public summary boundary. Only reviewed derived public outputs enter Intelligence. All raw archives, unrounded working tables and databases stay private. No paid services.

| Phase | Deliverable | Acceptance |
|---|---|---|
| 20 | Standardize commercial revenue labels and definitions. Broad mixed proxy as default, narrow for sensitivity. | Match the independent 2024 reconstruction. No hidden zero-fill or automatic classification of Child Health Plus. Consistent research, scenarios and exports. |
| 21 | Show coverage, commercial discharge penetration, estimated revenue share, contract strength and limits of contribution accounting. | Keep sites, certificates, years and pricing units distinct. Check flags, historical comparability and missing values. Do not invent payer-specific costs or an adjusted assumption. |
| 22 | Rebuild historical operating accounts from audited NY filings with fiscal dates, volume, compensation, cash and debt evidence. | Trace each included amount. Enforce signed operating and total income identities, compare 2024 to prior assets and expose incomplete years. |
| 23 | Match external audited statements and supplemental payment evidence. | Explicit entity, period, document and accounting treatment. Never count announced awards as receipts or add a payment twice. |
| 24 | Expand comparable commercial rates and evaluate reimbursement evidence. | Require aligned units, setting, code, plan and period. Test missing or ambiguous terms. State the limitations of comparing contracts with accounting yields. |
| 25 | Decompose the annual result and distinguish recurring pressures from short-term events. | Reconcile to published totals. Separate utilization, yield, mix and price hypotheses, expense buckets and financing commitments. Show residuals and denominator limits. |
| 26 | Estimate annual need under transparent support-removal and intervention scenarios and compare certificates. | Show baseline, scope of removed support, remaining gap, illustrative actions, income and capital constraints, missing evidence, persistence and sensitivity. Treat estimates as conditional, never as closure or aid eligibility decisions. |
| 27 | Integrate, independently review, stage and release. | Rerun offline and browser gates, reconcile every eligible filing, exercise adverse and missing cases and preserve rollback. Publish the exact reviewed application subtree after validation. |

## Design and guardrails

Work in parallel after the plan checkpoint. Retain the source layer, browser-side verified packages and local Python builds. Start with accounting identities, then quantify conditional changes. A service loss is insufficient to establish dependence. Operating break-even is the first test. Review repeated gaps, cash, capital service, exceptional revenue, liabilities and external evidence before considering broader viability. An operating shortfall describes a possible need. Affordable public funding requires a specified budget and explicit policy assumptions.

Separate routine Medicaid and Medicare payment from targeted assistance. Treat the latter as a disclosed subset. Keep unmeasured support as unknown, record scenario assumptions and exclude incompatible intervals. Avoid counting both a program detail and its parent. Label a reimbursement change applied to a revenue proxy as a scenario. Hospital-wide charges, negotiated prices and case counts cannot identify payer-specific variable cost. Evaluate bounded scenarios instead.

Start with `python -B -m unittest discover -s tests -t .`, `node --test tests/js/hospital-intel-*.test.js` and the two rebuild commands in [Validation](VALIDATION.md). Add source-specific and browser checks. Resume by checking GitHub heads, this file, validation and the handoff. Record results, any unresolved inputs and release references here as the work progresses.
