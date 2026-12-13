# Commercial price and charge comparisons

Reviewed 2026-12-13. The [earlier benchmark methods](PRICE_BENCHMARKS.md) remain applicable to NYC Health + Hospitals, Original Medicare and the earlier Stony Brook subset. The expanded inpatient selection includes all 132 earlier Stony Brook amounts. Do not add those amounts again.

## What can be inferred

The benchmarks answer three different questions.

- The facility price comparison asks what a hospital posted for a defined service and commercial label. It cannot establish utilization, the payer's final payment, the patient's liability, or realized net revenue.
- The contribution calculator asks whether a particular posted case amount would cover a user-specified variable cost if the amount were fully realized. A positive contribution could help pay fixed costs. Hospital sustainability still depends on volume, actual costs, revenue from other sources, capital needs and debt service.
- The filing comparison asks how much remains per dollar of a payer group's billed charges after its own allowances. It uses a different denominator from the estimated share of total patient revenue. Neither ratio measures payment relative to cost.

There is no verified crosswalk connecting a network contract to an Exhibit 46 financial reporting category. A change in the broad or narrow selection highlights the corresponding filing definition. It never reclassifies posted prices. June 2026 prices are excluded from historical 2024 calculations.

## Evidence and eligibility

The [source register](../../config/ny_benchmark_sources.json) pins hospital machine-readable files by retrieval time, URL, bytes and SHA-256. Keys `prices`, `prices_southampton` and `prices_eastern` must retain their reviewed names, dates, schema 3.0.0 and certificate 5151001H. Provider 330393 is shared. The three campuses represent a single system. See [CMS transparency resources](https://www.cms.gov/priorities/key-initiatives/hospital-price-transparency/hospitals) for federal file definitions.

| Campus | PFI | Disclosure date | MS-DRGs | Posted case amounts | With reference | Outpatient amounts |
|---|---|---|---:|---:|---:|---:|
| Stony Brook University Hospital | 245 | June 10, 2026 | 758 | 758 | 757 | 372 |
| Stony Brook Southampton Hospital | 889 | June 17, 2026 | 746 | 2,962 | 2,954 | 372 |
| Stony Brook Eastern Long Island Hospital | 891 | June 10, 2026 | 765 | 4,390 | 0 | 372 |

Across campuses, 772 distinct inpatient codes yield 8,110 case amounts. Only 3,711 have a qualifying reference. The outpatient intersection adds 1,116 amounts for 372 common combinations across 89 CPT codes. Coverage expands services within these files. It provides no representative estimate of statewide negotiating power.

The [builder](../../census_explorer/contracts.py) requires an explicit `Commercial` column and a reviewed label in `PLANS`. The list includes named exchange products and preserves their distinct labels. It excludes unknown products and public or mixed programs even when a source calls them commercial. Aetna Gated and Aetna Non-Gated remain separate. Label equality cannot prove identical benefits or networks. No estimates are weighted by enrollment, cases or market share.

For either setting the amount must be literal positive dollars with exact cent precision, facility billing, no modifier, third code, drug quantity or unit, percentage, algorithm, generic condition or payer note. Professional and daily rates are outside scope. The source hashes and column checks stop silent schema drift.

### Inpatient case comparison

Require an inpatient MS-DRG with revenue code 120. Exclude 998 and 999. Reject repeated case keys and require case-rate methodology. Preserve leading zeros. No cross-campus average or crosswalk to APR-DRGs is computed. The Medicare-linked proxy requires Aetna, ElderPlan and Empire Blue Cross Blue Shield Medicare Advantage rows for the same campus and DRG, each with the 100% Medicare reimbursement note and identical dollar value. Conflicting additional 100% disclosures invalidate the reference. Missing reference suppresses the ratio while preserving the eligible case amount.

Contribution per case equals posted dollars less assumed variable dollars for that case. The input is optional and resets on campus or code changes. It is uniform across the displayed labels. It excludes outlier adjustments, collection losses, fixed expenses and settlements. An assumed $40,000 cost for MS-DRG 470 at campus 245 produces $5,321 against the posted $45,321. No observed cost or actual margin is inferred.

### Outpatient service comparison

Match five-digit CPT, four-digit revenue code, exact payer and product, method and normalized description across all three campuses. Normalize revenue codes with leading zeros before deduplication. Trim description edges and compare uppercase text. Collapse identical repeats. Exclude a combination when any campus has an incomplete, contradictory or conditional record for that key. Fee schedules and case rates are separate baskets. There are seven product and method combinations, containing 8 to 78 common services each.

For each combination, divide each site's price by the three-campus median for that exact service. Multiply the geometric mean of these ratios by 100. A score of 110 means the equal-service geometric mean ratio is 1.10. Changing the product can change the service set, so scores from different baskets cannot rank plans. File dates differ by up to one week. A posted service may have no local volume.

## Realization from 2024 audited ICRs

Use [pinned NY filings](../../config/ny_icr_payers.json) and the same 121 certificates passing [payer reconciliation](../../census_explorer/payer_revenue.py). In Exhibit 46, group 36, narrow includes nonprofit indemnity, commercial indemnity and self-insured gross charges 303, 304 and 308 paired with allowances 203, 350 and 353. Broad adds HMO/PHSP Other 307 less 352, a mixed category that can include Child Health Plus. Medicare here uses 301 less 202 and excludes managed care.

Within the selected definition, divide total charges less allowances by total charges and multiply by 100 to get cents per charge dollar. The denominator must be positive and every component must have allowances between zero and its own charges. Sparse cells can contribute zero after reconciliation. A zero numerator remains zero. Missing or invalid ratios remain unavailable. The broad definition yields 118 valid observations and narrow yields 102. Their medians can differ in sample composition. These values precede unallocated deductions, bad debt and settlement effects. Never sum alternative definitions.

## Rebuild and verification

Use the prior reviewed warehouse, unchanged `intelligence/benchmarks.json`, pinned peer-inputs directory and annual ICR folder. Save input files under their register keys, outside the repository. Install the project's DuckDB dependency. Supply a new output path outside the source tree. From the repository root run the following after setting the indicated PowerShell path variables.

```powershell
python -B -m census_explorer.contracts "$warehouse" "$peers" "$icr" "$output"
Get-FileHash "$output", intelligence/contracts.json -Algorithm SHA256
python -B -m tests.verify_contracts "$peers" "$icr"
python -B -m unittest tests.test_contracts
node --test tests/js/hospital-intel-contracts.test.js tests/verify_benchmarks.cjs
```

The two hashes must match when reproducing this release. The [independent verifier](../../tests/verify_contracts.py) reads the pinned source files directly without importing the builder. It checks the inpatient price census for the reviewed labels, every published reference against three named Medicare-linked disclosures, every retained outpatient price and matching service description, and every broad result including missing values. Unit tests exercise ambiguity and negative controls. No raw source, warehouse or patient information belongs in the public repository.

The release pack `intelligence/contracts.json` uses integer cents. For each campus and DRG, `inpatient` stores a nullable reference then alternating zero-based plan indices and amounts. Each `outpatient` row stores CPT, revenue code, plan index, method index and amounts in `sites` order. Each `broad` value is a hundredth of a cent per dollar or null. Preserve the release ID and verify the digest before use. With the pack unavailable, the original inpatient subset and narrow profile remain available.

To update, review changes in identity, dates, products, code scope, units, overlap and source digests before changing any pinned inputs or thresholds. Re-run the full checks and browser validation. To roll back, restore prior matching assets and release manifest together.
