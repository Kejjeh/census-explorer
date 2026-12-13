# Scenario lab

The two exercises answer different questions. The financial ledger starts with one operating certificate. The diversion exercise starts with one facility identifier (PFI). There is no automatic conversion from projected stays to dollars. No scenario includes a claim about a particular closure, an assistance award or an individual patient's destination.

## Running and interpreting a scenario

Choose a hospital and open Scenarios. Each PFI retains its own controls until the page reloads. Shared links carry the site, view and definition. Manual assumptions stay in the open page. Review the controls before exporting a brief. Opening Scenarios makes the corresponding hypothetical inputs and results available for that site's briefing, including the starting assumptions. The reset buttons restore those starting assumptions. No browser storage, network request or server calculation occurs inside the scenario module.

Use the [2024 NY ICR](https://health.data.ny.gov/d/whw3-ek2d) net patient service revenue, expense and reported patient service result for one verified certificate. Multiple linked sites display the same underlying filing. Coverage uses the December 2026 Atlas directory. A missing, disputed, nonpositive-revenue or unreconciled filing yields no financial simulation.

### Financial ledger

Let R be reported net service revenue and E reported expense, expressed in nominal dollars. Enter changes and shares as percentages. The formulas below use decimal fractions. The user-entered funding change F is converted from millions of dollars.

| Quantity | Definition |
|---|---|
| Revenue at changed volume | R₁ = round(R × (1 + volume change)) |
| Revenue after rate changes | R₂ = round(R₁ × (1 + Medicaid revenue share × Medicaid rate change + Medicare revenue share × Medicare rate change + commercial revenue share × commercial rate change)) |
| Expense at changed volume | E₁ = round(E × (1 + variable expense share × volume change)) |
| Expense after wage changes | E₂ = round(E₁ × (1 + labor share × labor unit cost change)) |
| Patient service result | R₂ − E₂ |
| Service margin | (R₂ − E₂) / R₂ |
| Adjusted balance | R₂ − E₂ + F |
| Break-even gap | max(0, −adjusted balance) |

Use the selected [2024 payer proxy](PAYERS.md). Broad applies the commercial rate change to indemnity, self-insured and all mixed HMO/PHSP Other exposure, which can include Child Health Plus. It covers 121 of 127 verified filings. Narrow omits HMO/PHSP Other and is available in 105. Missing breakdowns start at illustrative weights of 30% Medicaid, 35% Medicare and 25% commercial, leaving 10% at unchanged rates. The app never silently substitutes a different definition. A global switch replaces these three weights and keeps the other controls. Editing any payer weight makes the entire trio manual until restored or reset. The briefing refreshes the current site's calibrated calculation before export.

Variable costs default to 30% of expenses and labor to 55%. These are editable illustrations. The app never substitutes discharge shares for revenue shares. The three payer shares together cannot exceed 100%. The commercial impact is the adjusted balance minus the balance with commercial rate change set to zero. It is already included in the ledger. The SPARCS percentage beside the inputs is site-level inpatient context only. See the [payer mix analysis](COMMERCIAL.md). Other payment rates and unit costs stay fixed. The volume slider assumes all activities scale together, including revenue streams that in practice may respond differently. Enter only incremental funding outside any amount already reflected in rates. Changes in DPT classification, settlement timing, cash balances, other income and contract-specific reimbursement rules require separate review. The result is conditional patient service income plus the entered adjustment. It is unsuitable for inferring solvency or estimating an award.

A five-line bridge assigns the interaction terms to the rate and labor effects after volume changes. The five lines must sum to adjusted balance less the reported result. Marginal sensitivities change one driver by one additional percentage point with the rest held fixed.

For 2,000 draws, the same seeded sequence generates five independent changes centered on the selected volume, Medicaid rate, Medicare rate, commercial rate and labor cost settings. Each draw adds the chosen half-width times the difference of two independent uniform draws, a symmetric triangular shock. The half-width defaults to 3 percentage points and can be set to zero. Shares and funding stay fixed. Published 5th, 50th and 95th percentiles are nearest-rank estimates of the adjusted balance. The negative fraction is a frequency under the assumed shocks. The shocks are uncalibrated and exclude joint market shocks and structural changes.

## Site diversion

Use reportable [2024 SPARCS inpatient discharges](https://health.data.ny.gov/d/sf4k-39ay) at the selected site. Displaced stays equal its annual count times the displacement fraction, rounded to whole stays. The default 100% represents a hypothetical full closure. Exclude the selected PFI, missing coordinates, out-of-radius sites, current rural emergency hospitals, sites without at least 11 reportable stays and sites without positive [staffed acute beds](https://health.data.ny.gov/d/2dbc-sqe7). Preserve unmatched demand even if no receiving site is eligible.

Each receiving site gets a weight equal to its annual stays divided by the greater of one and the straight-line distance in miles raised to the distance exponent. Use a spherical radius of 3,958.8 miles. The default search radius is 20 miles with exponent 1.5. Exponent zero makes the shares proportional to historical activity alone. The map uses a local equirectangular projection for orientation. The weight calculation uses great-circle distance.

The receiving cap is the lesser of these whole-stay quantities, each rounded down.

- Staffed beds × assumed spare fraction × 365 ÷ assumed length of stay.
- Historical site stays × added-volume ceiling.

The 8% spare share, five-day length of stay and 15% growth ceiling are illustrative. The 365 days represent a stylized annual scenario. The staffed adult acute bed snapshot is dated separately from the discharge series. Adult acute beds and all-payer inpatient discharges cover different populations. A single snapshot cannot establish spare capacity. This method cannot establish service-line compatibility, patient access, travel times, out-of-state choices or existing utilization at any specific moment.

Allocate by gravity weights, cap constrained sites, then redistribute remaining displaced stays among sites still eligible. Round once by largest fractional remainder, with ties settled by identifier. Assigned stays plus unallocated stays must equal displaced stays. Unallocated stays are outside the modeled limits, which does not establish that people would go without care.

## Verification

```sh
node --check intelligence/scenarios.js
node --test tests/js/hospital-intel-scenarios.test.js
ATLAS_SCENARIO_SITE="$SITE" ATLAS_SCENARIO_OVERLAY="$OVERLAY" node --test tests/js/hospital-intel-scenarios.test.js
```

The third command uses local reviewed December site files and an Atlas HTML overlay. The additional test verifies their checksums and never retrieves data from the network. In PowerShell, set `$env:ATLAS_SCENARIO_SITE` and `$env:ATLAS_SCENARIO_OVERLAY` to those directories before running the same Node command. Set both to the same directory for a complete reviewed mirror.

All six synthetic tests and the optional release test passed. There were 195 mapped sites with verified financials covering 127 distinct certificates, and 198 sites with both coordinates and reportable 2024 stays. For PFI 1176, the cost-squeeze preset changes volume by −4%, Medicaid rates by +5%, Medicare rates by −2%, labor unit costs by +6% and funding by −$10 million. Under the original illustrative shares the hypothetical adjusted balance is −$120,708,081. Under the 2024 calibrated shares it is −$115,502,240. A separate 75% diversion exercise with two miles, 1% spare share, nine days, 15% added-volume ceiling and exponent three displaced 10,808 stays. The calculation assigned 687 and left 10,121 outside the modeled limits. Independent decimal ledger arithmetic and a spherical law of cosines radius check reproduced both the balance and the constrained slot total.
