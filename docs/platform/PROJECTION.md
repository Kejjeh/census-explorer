# Five-year plan

Open **Five-year plan** for a selected hospital. Start from Reset to reproduce a flat filing. Change the annual rates, run a preset or apply the minimum rate calculated for a chosen year-five margin. Cost pressure combines −1% demand growth with +4% pay, +5% supplies and +2% remaining cost growth. Rate relief applies +4% Medicaid and commercial, +2% Medicare and +2% to each cost rate. These are analyst examples. A preset replaces all numeric inputs. A payer or cash reference button replaces only its named fields. Valid inputs persist in page memory by release and site until reload. A shared route carries the site, view and payer definition. It omits scenario settings. Export CSV saves the current assumptions and ledger locally. No additional network requests or browser storage are needed after the host loads the reviewed releases.

## Scope and checks

Use the [NY 2024 ICR](https://health.data.ny.gov/d/whw3-ek2d) and [NYS instructions](https://healthweb-back.health.ny.gov/facilities/hospital/rate_setting/instructions/docs/2025-05-27_2024_icr.pdf). See the financial reporting exhibits beginning on page 31 and the [payer derivation](PAYERS.md). Project one unique reporting certificate across all linked sites. The base period can straddle calendar years. The years 2025 through 2029 label successive reporting cycles following ICR 2024. Every value after the base is hypothetical. This is a separate ledger from the [one-period scenario](SCENARIOS.md) and from the retrospective statistical models.

Require positive verified net patient revenue R and expenses E. Check R − E against the reported service result in whole dollars. When supplemental accounts are loaded, cross-check all three figures, service result plus other operating revenue O against operating result, and operating result plus signed nonoperating items N against reported net income. Require R + O > 0. Reject mismatches. Without these accounts, report only service result plus incremental support, withholding operating, income, cash and debt measures.

Start with the globally selected [Exhibit 46 shares](PAYERS.md). Broad commercial proxy applies the shock to indemnity, self-insured and mixed HMO/PHSP Other, which can include Child Health Plus. Narrow commercial excludes the mixed component. Missing selected coverage starts with illustrative 30% Medicaid, 35% Medicare and 25% commercial weights. Switching definitions updates only automatically assigned payer shares. An edit to any of the three freezes the set until the user restores the selected shares, applies a preset or resets. CSV exports record both the selected definition and whether the simulated shares were calibrated, illustrative or manual. Discharge shares and individual case prices never enter the calculation. Shared discounts and adjustments are allocated proportionally. The initial commercial mix cannot establish a causal rate or margin advantage.

## Annual ledger

Inputs are in percentage units or millions of nominal USD as labeled. Formulas use decimal rates. Round monetary components to whole dollars with JavaScript Math.round before adding. Ledger totals use unrounded ratios. All share sums must be at most one. Reject paths exhausting more than the available payer share, making net or modeled revenue or expense nonpositive, or reducing expense below the entered fixed charges.

For cycles t from one through five, apply these rules.

- Demand index relative to the base is (1 + demand growth)^t. If starting occupancy o is entered, effective volume V is the smaller of demand and ((1 + bed growth) / (1 + length-of-stay growth))^t / o. Occupancy is V times the reciprocal of this capacity index. The UI scales indexes to 100. Without o there is no cap, and bed or stay changes require o. This deliberately coarse test assumes the same limit on total base activity as on inpatient volume. It discards excess demand and does not model queues, diversion, actual spare beds or a staffing constraint.
- Transfer t times the yearly shift from Medicaid to commercial at base prices. A negative shift reverses the transfer. For each of the three payers multiply its resulting share by ((1 + its annual rate)^t − 1). Add one to their sum to obtain the price factor. Multiply R by V and the price factor. Round and add the signed annual service revenue change. A shift alone leaves total receipts unchanged when all prices stay flat.
- Reserve any entered depreciation D and interest I inside E. Divide E − D − I into labor, supplies and remainder. Defaults of 55% and 20% for the first two are illustrative. Round the first two amounts without exceeding the pool and assign the residual to the last. Grow labor by the product of pay and staffing factors, supplies by the unit cost factor times V, and remainder by the other cost factor. All annual growth compounds. Add back D + I and the signed annual service cost change. A service opening or reduction is a flat annual dollar change beginning in cycle one, outside the growth and volume factors. Its implied staff and utilization must be assessed separately.
- Keep O and N constant. Add recurring support each year and the one-time grant in cycle one only. Include support in operating revenue. Enter only amounts additional to existing reimbursement and grants. Patient result equals net patient revenue less expense. Operating result B equals modeled total operating revenue T less expense. Operating margin is B / T. Net income equals B + N. The break-even gap is max(0, −B). Where O and N are unavailable, the displayed balance and denominator cover patient services plus support only.

## Cash and debt sensitivities

Leave all five fields blank by default. A blank interest or depreciation amount leaves that expense in the general cost pool. Any output needing an unknown amount is withheld. Zero is an explicit assumption. Copying references uses available nonnegative ICR cash, depreciation, capital spending, principal payments on capital debt and gross interest on capital debt. Check scope before applying. Capital borrowing omits other debt, capital interest excludes leases and credits, and depreciation excludes amortization. Entering interest and depreciation assumes both are already included in reported expenses.

| Sensitivity | Calculation and limits |
|---|---|
| Annual net cash change | Net income + D − principal − capital spending |
| Closing cash | Prior closing cash plus annual change. Requires starting cash. A negative value represents the cumulative financing gap. |
| Days cash proxy | 365 × closing cash / (expense − D). Requires nonnegative closing cash and positive cash expense. |
| Debt cover proxy | (Net income + D + I) / (I + principal). Requires positive debt service. |

Assume flat annual cash inputs. Changes in working capital, settlement timing, new borrowing, restrictions on cash, asset purchases changing future depreciation and debt amortization schedules are outside this exercise. These sensitivities cannot establish actual liquidity, debt covenant compliance or solvency.

## Target and conditional range

For any valid scenario, holding volume and costs fixed, year-five margin is nondecreasing in each payer rate. Search −25% through +25% by binary search on integer basis points. Reject infeasible low rates and flag an unreachable target or zero exposure. Applying the lowest feasible tested rate replaces the current annual rate. A zero target solves for break-even. Independently, the year-five additional support needed at existing rates is max(0, (target × T − B) / (1 − target)), rounded up to the next whole dollar after a floating-point tolerance of 0.0000001 dollar. The target denominator grows with support. This is a single-year alternative. Earlier deficits may persist.

Use 500 simulated five-year paths with a fixed 32-bit linear congruential generator. Starting at 202416, update the state by multiplying by 1664525 and adding 1013904223 modulo 2^32. Divide by 2^32 to obtain each uniform draw. In each cycle apply the selected half-width in percentage points times the difference of two fresh uniforms, in order, to Medicaid, Medicare, commercial, demand, pay, supplies and other costs. Draws compound annually. Staffing, capacity, mix and signed dollar changes stay fixed. The annual 5th, 50th and 95th percentiles use nearest rank. The below-zero fraction counts strictly negative margins. If a draw would produce an invalid ledger, withhold the entire distribution. These assumed independent triangular shocks omit shared shocks, correlations, parameter estimation and structural change. The displayed frequency cannot be interpreted as an empirical risk estimate.

## Verification

Run these offline checks from the repository root.

```sh
node --check intelligence/projection.js
node --test tests/js/hospital-intel-projection.test.js
ATLAS_SCENARIO_SITE="$SITE" ATLAS_SCENARIO_OVERLAY="$OVERLAY" ATLAS_PROJECTION_ACCOUNTS=intelligence/accounts.json node --test tests/js/hospital-intel-projection.test.js
```

The final check uses the reviewed local December site and Atlas HTML overlay. PowerShell users can set the three environment variables before running the same Node command. The tests include synthetic ledgers, switching definitions, manual overrides, exported assumptions and a full release comparison. The verified mirror contained 195 linked sites, 127 distinct certificates, 121 broad and 105 narrow payer estimates. Flat operating results and net income reconciled for every cycle across all 195 linked sites. The adverse preset reduced balances. A first-year 5% rate change on the selected exposure at PFI 1176 added $905,860 under broad and $647,752 under narrow. These are hypothetical changes in patient revenue. Revalidate these counts and checksums on refresh. To roll back the feature, remove the projection route and its script and stylesheet from the host together. No migration or write-back is needed.
