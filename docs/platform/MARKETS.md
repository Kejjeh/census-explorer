# Competitive market intelligence

Open Markets in the hospital intelligence view. Select a hospital and primary payer. The bars show annual activity at that site from all origins. Choose a discharge year and an earlier comparison, then use **Load** to request the selected pair or **Load 2019–24** for all six years. **Play years** steps through verified years only. Its first frame has no comparison. Subsequent frames compare against the previous verified frame. Check the displayed comparison year when a source is missing.

## Inputs and controls

[Example for SBH Health System, Medicaid, ZIP 104](https://kejjeh.github.io/census-explorer/intelligence/#markets?site=1176&payer=Medicaid&year=2024&base=2023&zip=104). Choose **Load 2023 + 2024** on a fresh visit. The selected ZIP is an origin prefix. If it has no reportable stays, the view notes the missing result and identifies any substitute. Use **Copy link** to share the selected hospital, payer, year, comparison, origin, map measure, map extent and ranking. The URL fragment excludes scenario assumptions. A new tab still needs explicit loading.

- A load requests statewide NYSDOH SPARCS counts grouped by ZIP prefix, facility and first payer. It omits the selected site, ZIP, cookies and referrer. The first five years use `zip_code_3_digits`, while 2024 uses `zip_code`. Ascending release IDs are [4ny4-j5zv](https://health.data.ny.gov/d/4ny4-j5zv), [nxi5-zj9x](https://health.data.ny.gov/d/nxi5-zj9x), [tg3i-cinn](https://health.data.ny.gov/d/tg3i-cinn), [5dtw-tffi](https://health.data.ny.gov/d/5dtw-tffi), [46xm-urtu](https://health.data.ny.gov/d/46xm-urtu) and [sf4k-39ay](https://health.data.ny.gov/d/sf4k-39ay).
- Primary Medicaid and Medicare use their named categories. Commercial combines Blue Cross/Blue Shield with private health insurance. Other categories still count in all payers. Results remain in tab memory. Source records are grouped discharges and can include repeated stays.
- The browser rejects truncated, duplicate or inconsistent groups. The code checks statewide totals, available site totals and pinned payer totals before computing market measures. Counts below 11, additional complementary cells and unlisted destinations stay out of the mapped rows. Complete denominators include unlisted stays. Area totals, site totals and suppressed cells must never be exported together to recover masked values.
- The map uses the median coordinates of facilities in a ZIP prefix. Its circles indicate reportable origins, without implying residential coordinates, catchment boundaries or travel paths. Unmapped areas remain available in the ZIP table.

## Interpreting results

Let `n(i,z,t)` denote stays at site i from ZIP prefix z, `A(z,t)` all area stays and `S(i,t)` all stays at the site, with year t and payer fixed. Local share uses `n/A`, and origin reliance uses `n/S`. An absent origin is unavailable. Changes require reportable counts for both years. Opening dates after the initial year began trigger a caution, and a merger or coding change can still affect interpretation.

1. For a paired origin, calculate expected stays at the initial share as `round(A1 × n0 / A0)`. The area effect equals expected minus initial stays. The share effect equals final minus expected stays. Their sum balances to reported change.
2. The recovery scenario sums only negative share effects in absolute value over paired ZIPs. Multiply that sum by the selected recovery fraction and round once. This holds other ZIPs and local volumes fixed and does not model where any hypothetical additional stays come from. The coverage denominator is the current site total.
3. The overlap floor is the sum over shared visible origins of the smaller of the two sites’ origin reliance shares. All other origins contribute unknown, nonnegative amounts. The result is a lower bound on matching origin profiles. It cannot identify individual care transitions.
4. The competitor analysis restricts to paired areas where the focus hospital lost local share and the other site also had paired counts. It sums only positive peer share effects within those areas. A peer gain may exceed the focus loss. Never sum these gains as patients leaving the focus hospital.
5. The Herfindahl–Hirschman index uses squared percentage shares on a 0–10,000 scale. For recorded facility identifiers, let `B` be the sum of squared visible shares. Let `u` be the unlisted percentage. The displayed interval runs from `B` to `B + u²`, rounded outward if the bounds differ. This lets unresolved volume be arbitrarily fragmented or assigned to a single unlisted destination. The index treats campuses individually. Economic market boundaries and system-level concentration require independent definition.

## Verification

Run `node --test tests/js/hospital-intel-markets.test.js` and `node --test tests/js/hospital-markets.test.js`. The first suite compares the standalone core against the upstream reconciliation functions and verifies masking, source restrictions, HHI bounds, paired flows, overlap, recovery, and explicit loading with synthetic data. The second covers the source dashboard's original reconciliation and complementary masking. Neither suite contacts NYSDOH.

For live integration, open SBH Health System (PFI 1176), Medicaid, 2024 versus 2023. Load both years and choose ZIP 104. The December release benchmark is 8,822 to 7,439 stays, an area effect of −247 and a share effect of −1,136. Confirm that a missing or rejected year stays unavailable before resuming comparisons.
