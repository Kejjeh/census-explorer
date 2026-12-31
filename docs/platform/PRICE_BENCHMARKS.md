# Phase 12 · Hospital payment and contract benchmarks

[Price benchmarks](https://kejjeh.github.io/census-explorer/intelligence/#benchmarks?site=245) keeps four different units of analysis separate. Annual public claims measure paid amounts for Original Medicare patients. Hospital price disclosures describe nominal contract terms. Cost reports describe accounting categories. One hospital can represent several campuses or share a filing with others. Never sum shared identifiers across campuses.

## Statewide inpatient payments

Use the [CMS 2024 Inpatient Hospitals by Provider and Service](https://data.cms.gov/provider-summary-by-type-of-service/medicare-inpatient-hospitals/medicare-inpatient-hospitals-by-provider-and-service) file for NY providers paid under IPPS. Count one CCN for each exact MS-DRG, including severity and complication suffixes. Reject duplicate provider-code pairs, nonpositive payments and published counts below 11. Never estimate an unavailable amount. Round the two source averages independently to cents with half-up arithmetic. Total includes Medicare payments, beneficiary responsibility and third-party payments. Medicare-only excludes the other amounts.

Of 8,310 NY provider-code groups at 125 providers, 118 providers match an Atlas CCN. Retain the eleven codes with the most distinct linked providers plus 470, the existing joint replacement example. This yields 1,241 rows at 124 providers, 117 linked. Statewide medians include unlinked providers. The regional control uses only providers whose linked campuses agree on NYC (five boroughs), Long Island (Nassau and Suffolk) or all remaining NY counties combined. Multi-region providers have statewide comparisons only. Attribution follows current Atlas links and can differ from historical boundaries.

Each provider receives equal weight, including the selected provider. Quantiles use linear interpolation at (n−1)p. A selected provider's percentile is 100 times (number below + half tied) / n, suppressed when fewer than five providers report or the selection is absent. Comparisons describe variation among published averages. Geography, patient mix within the DRG, teaching adjustments, outliers and other policies remain uncontrolled. Regional composition may change with the chosen code. The Markets link provides separate destination concentration measures with suppression bounds. It does not establish bargaining power.

## NYC fixed basket

Use the [previously reviewed rates](PAYERS.md) as of May 1, 2026. The complete rectangle is 11 locations × 10 severity-one APR-DRGs × 6 commercial plan labels. An invalid cell suppresses the index. No MS-DRG crosswalk is applied. Divide each rate by its median across the eleven locations with that exact code and plan. Multiply the geometric mean of the selected ratios by 100. Users can select one plan or weight all 60 cells equally. The reference is 100 for parity in each cell. A score of 110 represents a 10% geometric premium. Report the interquartile range and maximum divided by minimum. Several plans and locations share terms. Results measure the disclosed basket and cannot estimate statewide commercial prices, actual utilization or independently negotiated contracts.

The 660 published amounts agree with the earlier extracted [workflow artifact](https://github.com/Kejjeh/census-explorer/actions/runs/49155317656) and all eleven source identities and digests agree with the [review pins](../../config/ny_rate_checks.json). The 6.43 GB of raw NYC contracts were unavailable for a second local extraction. Follow [the acquisition instructions](PAYERS.md) to replay.

## Stony Brook contract references

The three [pinned campus files](../../config/ny_benchmark_sources.json) were retrieved December 13, 2026. Use the June 10, 2026 files for University and Eastern Long Island, June 17 for Southampton. Keep the same twelve MS-DRG codes as an exploration set. For each site and code require unmodified inpatient facility rows with positive standalone dollars, explicit commercial case-rate methodology, no algorithm, percentage or conditional note, and a unique amount and terms. Identical duplicates collapse. The 132 case rates represent 12 at University, 48 at Southampton and 72 at Eastern Long Island. Each plan appears under its original label. No cross-campus averaging or assumed product equivalence.

For a nominal Medicare-linked comparison, require three Medicare Advantage disclosures (Aetna, ElderPlan and Empire Blue Cross Blue Shield) in the same hospital file, for the same code and billing scope, to specify 100% Medicare reimbursement under the hospital's “other” methodology. Require complete agreement to the cent. Divide commercial case dollars by this common hospital-posted MS-DRG reference. These references are contract proxies. MA benefits, payment methodology, adjustments and settlement may differ from actual FFS claims. No prior-year FFS amount is used for ratios. This supports 60 nominal comparisons at two sites. Withhold all 72 ratios at Eastern Long Island. No matched statewide direct commercial-to-FFS price estimate is supported by these inputs. Expanding verified hospital disclosures remains an open acquisition task.

A raw audit found that legacy comparison files omitted units. Across all three sites Cigna Commercial 470 is $4,471 **per day**. Cigna Commercial CPT 70551 is $2,328 **per unit**. The Finances lookup preserves individual dollar disclosures for other selections and suppresses comparative statistics where billing terms are unverified. Neither example contributes a case price.

## Reported revenue per charge dollar

Use [Exhibit 46 group 36](PAYERS.md) for all services. From the 127 linked 2024 certificates, five fail scope checks and one fails allocation checks. Of 121 reconciled certificates, 102 have eligible core commercial figures and 120 have eligible non-managed Medicare figures. For each payer separately calculate 100 × (gross − specific allowances) / gross, in cents retained per dollar billed. Core uses charges 303, 304 and 308 with allowances 203, 350 and 353 respectively. Medicare uses 301 and 202. Withhold groups without positive aggregate charges or with a negative amount or allowances exceeding charges in any component. This stricter rule explains the smaller count than the commercial revenue-share calculation. Shared deductions and bad debts have not been allocated. Differences in service mix and charge schedules prevent interpreting ratios as contract price differences. The application shows levels and medians separately.

## Rebuild and rollback

Keep all inputs outside the repository. Use the pinned analytics environment, [warehouse](WAREHOUSE.md), [ICR ZIP](../../config/ny_icr_payers.json), [four source files](../../config/ny_benchmark_sources.json) named by manifest key, and earlier NYC extraction artifacts. The code reads no network resources. Source changes require new review.

```sh
python -B -m census_explorer.price_benchmark "$WAREHOUSE" "$PEERS" "$ICR" ../work/phase12.json
python -B -m tests.verify_prices ../work/phase12.json "$PEERS" "$ICR" "$NYC_REVIEW"
python -B -m unittest tests.test_price_benchmark
node --test tests/verify_benchmarks.cjs tests/js/hospital-intel-payers.test.js
```

The independent verifier recalculates payments with DuckDB SQL, parses Exhibit 46 separately and checks contract amounts and reference terms by named header. Compare the approved 42,532-byte JSON (SHA-256 `01cecfdf52bb46d8e4bfd6fdd3eb0890affaf90f19a5183a3d552ee103fffe60`) before copying to the release. Its provider arrays store discharge count, total cents and Medicare cents. Contract arrays store reference cents or null and commercial amounts by plan. Realization arrays store hundredths of a cent for core commercial and Medicare. Roll back the entire matching Intelligence bundle, including the digest manifest. Preserve the Cigna correction on future releases.
