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

## Phase 15 · Compare sites over time

Once a year loads, the peer selector starts with the largest measured overlap. Select another hospital to keep it fixed across years. **Lead over peer** shades the map by the focus site's percentage share minus the peer's percentage share, using the same origin, payer, year and full area denominator. A lead of +2 pp means two more stays per 100 area stays at the focus site. Either share can be shown independently in the annual table. A gap requires two reportable observations. Muted circles include unpaired origins, so consult the accompanying values before interpreting a tie.

The annual table uses one scale for both hospitals across the six years. Only verified years participate in playback. A change in radius between frames illustrates two reportable endpoints and has no interpretation between those years. A reduced-motion preference disables interpolation. Playback and year selection preserve the chosen ZIP and show unavailable cells when coverage changes. A new direct link with an unavailable ZIP falls back to an identified substitute unless the link carries the fixed-ZIP setting. The copied link includes the selected peer PFI, county FIPS and overlay. Scenario assumptions remain local.

## County context and diversion

The second map works before a ZIP download. Use the county menu or select the map, then choose **Zoom to county**. The starting county is the focus hospital's directory county. A single hospital PFI links to its directory county by five-digit FIPS. No residential county is inferred from postal prefixes or point markers.

The [diversion stress test](SCENARIOS.md) retains that site's assumptions in this tab. Markets reuses the last valid settings for the same release or starts with the default hypothetical full closure. Only 2024 all-payer discharges and the dated NY staffing snapshot enter the model. The selected ZIP filters are independent. Each receiving county gets the sum of its facilities' modeled annual capacity and assigned stays. The view rejects duplicate receiving sites, unresolved destination FIPS, assignments exceeding modeled capacity and unreconciled totals. Every displaced stay must be assigned or explicitly unallocated. Zero assigned stays leaves the mean distance unavailable. Zero modeled slots need not indicate zero hospital beds.

The distance display weights straight-line facility separation by assigned stays. The share over ten miles divides assignments to sites strictly farther than ten miles by total assigned stays. The threshold is descriptive. Actual origins, route times, cross-border options, service compatibility and patient travel costs remain unknown.

The Census measures use 2019–2023 ACS five-year estimates with 2023 county boundaries. Each layer shades the estimate using fixed display bins. County details show 90% margins of error and distinguish controlled totals from missing uncertainty. These characteristics describe county residents and households. They do not measure the vulnerability of a particular patient or imply that a demographic group uses a particular hospital.

| County measure | Universe and cells |
|---|---|
| Population | Residents, B01003_001 |
| [No vehicle](https://api.census.gov/data/2023/acs/acs5/groups/B08201.html) | Households without a vehicle available, B08201_002 divided by B08201_001 |
| [Below poverty](https://api.census.gov/data/2023/acs/acs5/groups/B17001.html) | People below poverty in the past 12 months among people with status determined, B17001_002 divided by B17001_001 |
| Foreign-born share | Foreign-born residents, B05002_013 divided by B05002_001 |
| College attainment | Adults age 25 or older with at least a bachelor's degree, B06009_005 plus B06009_006 divided by B06009_001 |

The Atlas seed supplies population, nativity and educational attainment. For the other two measures, run `python -m census_explorer.access_context PRIVATE_ACS_FOLDER` against the Census summary files. Append `--fetch` only for explicit acquisition. Compare the returned sources, digests, fallback flags and all 62 county pairs to `intelligence/access.json` and preserve the retrieval date. For the subset fraction p = numerator / denominator, the percent MOE is 100 times the square root of numerator MOE squared minus (p times denominator MOE) squared, divided by the denominator. A negative radicand uses addition and records the affected geography. No geography needed that fallback in this release.

## Verification

Run `node --test tests/js/hospital-intel-market-expansion.test.js tests/js/hospital-intel-markets.test.js tests/js/hospital-intel-scenarios.test.js tests/js/hospital-markets.test.js`. The expansion suite covers missing peer data, pinned ZIP playback, control restoration, FIPS matching, allocation accounting, uncertainty display and the 62-county access product. Browser-like fixtures exercise event handling without live requests.

On 2026-12-13 the local release audit matched the seed, map and mix SHA-256 pins. All 218 site county identifiers matched the 62 mapped counties. The default exercise reconciled for all 198 sites with mapped and reportable 2024 inputs. The other 20 sites were ineligible. At PFI 1176 the default displaces 14,411 stays, assigns 14,411 across eligible destinations, assigns 7,349 of them to the Bronx and leaves zero unallocated. Of the assigned stays, 1,421 go over ten straight-line miles. These are reproducible scenario checks. The separate live ZIP benchmark below requires NYSDOH access.

Reproduce the pinned release audit with `node tests/js/hospital-intel-market-expansion.test.js --verify-release "$SITE" "$OVERLAY"`. The first folder contains the existing public data tree. The overlay contains the matching atlas.html. If both are in a single release directory, omit the second folder. No network access is needed.

For live integration, open SBH Health System (PFI 1176), Medicaid, 2024 versus 2023. Load both years and choose ZIP 104. The December release benchmark is 8,822 to 7,439 stays, an area effect of −247 and a share effect of −1,136. Confirm that a missing or rejected year stays unavailable before resuming comparisons.
