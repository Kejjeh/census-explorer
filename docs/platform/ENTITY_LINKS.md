# Site-to-filing financial links

Review checkpoint · 2026-12-15 · base `review/atlas-workbench` 3d0b4c8. This note covers the NY ICR certificate filings that the Intelligence app and the five-year outlook attach to directory sites. Production and the published Atlas pages are unchanged.

## Root cause

The app joins each directory site to `data.icr[year][site.certificate]` for every year from 2010 to 2024. `site.certificate` is the site's **current** HFIS operating certificate (directory release `hospitals-20261212T234725+0000`). Mergers move sites onto other certificates, so a current certificate says nothing about which hospital a 2010 to 2024 filing covered.

Mount Sinai Brooklyn (PFI 1324, 3201 Kings Highway) is now listed under 7002002H. Every 7002002H filing from 2010 to 2024 is Mount Sinai Beth Israel, a Manhattan hospital that is not a current directory site. Brooklyn filed its own ICR every year as 7001041H. In 2010 to 2012 that filing was named "Beth Israel Medical Ctr - Kings Highway Div", in 2013 and 2014 "Beth Israel Medical Center/Beth Israel Brooklyn", in 2015 "Mount Sinai Beth Israel Brooklyn", and from 2016 "Mount Sinai Brooklyn". So the Brooklyn page showed Beth Israel's $546.1M 2024 net patient revenue. Brooklyn's own 2024 figure is $192.4M. The five-year outlook listed Brooklyn and the Behavioral Health Center under Beth Israel's filing as an "exact" link. Its hard-coded warning covered only that one case.

## Method

`python -B -m census_explorer.financial_links` reads the pinned Pages commit f14778b through Git, with no network access. It takes the sites from the `records` block in `atlas.html` and the verified ICR rows for 2010 to 2024 from the hashed finance parts, using the same uniqueness rule as `intelligence/source.js`. It applies [reviewed evidence](../../config/financial_links.json) and classifies every site and year (218 × 15 = 3,270 rows) in [financial_links.csv](evidence/financial_links.csv).

| Status | Rule | Site-years |
|---|---|---:|
| campus | The filing's certificate covers only this site that year | 1,380 |
| consolidated | The filing covers two or more current sites that year | 1,122 |
| no filing | No unique verified filing under the current certificate | 381 |
| withheld: separate filing | The site filed its own ICR under another certificate that year | 269 |
| withheld: site not open | The HFIS opening year is later than the filing year. The 1901-01-01 placeholder is ignored. | 89 |
| withheld: filer is another hospital | The filer is not a current site on the certificate | 29 |

The generator fails if any filing outside the directory, in any year, is not explained. A filing can be explained as one of these:

- a site's own separate filing, with its exact year span checked
- an earlier certificate of the same site, with no overlap with the current certificate's filings
- a filer outside the directory
- a hospital with no current site
- a suffix sibling of a directory certificate

It also fails if a reviewed filer name or year span changes. The review accounts for 95 certificates that have no exact directory match.

Every ICR filing is at certificate level. In the CSV, `scope` is `campus` when the filing covers exactly one current directory site in that year and `consolidated` when it covers several, so the amounts are never split between sites. `campus` is a directory match, not proof that the amounts belong to one campus: a filing can also cover closed sites or units outside the directory. Historical ownership needs separate confirmation before a filing is assigned to a campus. Audited financial statements and CMS cost reports have their own scopes. See [ACCOUNTS.md](ACCOUNTS.md) and [CMS_HISTORY.md](CMS_HISTORY.md).

## 2024 substitutions now withheld

| PFI | Site | Was shown (current certificate, 2024 net patient revenue) | Own 2024 filing | Reason |
|---|---|---|---|---|
| 208 | Golisano Children's Hospital of Buffalo | 1401014H Kaleida Health Systems $1,412.2M | 1401002H John R Oishei Children's Hospital $322.9M | separate filing |
| 704 | St. Anthony Community Hospital | 5957001H Westchester Medical Center $1,896.8M | 3529000H St Anthony Community Hospital $83.5M | separate filing |
| 708 | Port Jervis Community Hospital | 5957001H Westchester Medical Center $1,896.8M | 3535001H Bon Secours Community Hospital $73.1M | separate filing |
| 779 | Good Samaritan Hospital (Suffern) | 5957001H Westchester Medical Center $1,896.8M | 4329000H Good Samaritan Hospital of Suffern $361.7M | separate filing |
| 885 | NYU Langone Hospital - Suffolk | 7002053H NYU Langone Hospitals $8,131.2M | 5123000H Long Island Community Hospital $360.2M | separate filing |
| 896 | Good Samaritan University Hospital St. Charles Campus | 5154001H Good Samaritan Hospital Medical Center $861.0M | 5149001H St Charles Hospital $252.7M | separate filing |
| 989 | HealthAlliance Hospital | 5957001H Westchester Medical Center $1,896.8M | 5501000H HealthAlliance Mary's Avenue Campus $155.9M | separate filing |
| 1324 | Mount Sinai Brooklyn | 7002002H Mount Sinai Beth Israel $546.1M | 7001041H Mount Sinai Brooklyn $192.4M | separate filing |
| 15437 | Mount Sinai Behavioral Health Center | 7002002H Mount Sinai Beth Israel $546.1M | none | filer is another hospital |
| 15684 | Claxton-Hepburn Medical Campus | 2238700C Carthage Area Hospital $99.1M | 4401000H Claxton-Hepburn Medical Center $96.9M | separate filing |
| 15897 | Montefiore Einstein Children's Center for Mental Health | 7000006H Montefiore Medical Center $3,916.9M | none | site not open (2025-12-18) |

Separate filings in earlier years affect another 20 sites. Examples: NewYork-Presbyterian Brooklyn Methodist to 2022, Interfaith and Kingsbrook to 2020, North Central Bronx to 2021, Stony Brook Southampton to 2017, and Eastern Long Island to 2019. See the [review file](../../config/financial_links.json). Ten more sites that opened after 2010 lose the years before they opened.

## What changed

- **Intelligence app.** The new `intelligence/links.js` is generated. `source.js` applies it once after the hash checks. For a site withheld in 2024, `certificate` becomes `null` and `hfisCertificate` keeps the HFIS value. Every financial view then takes its existing "no verified filing" path. For withheld earlier years, Overview, Finance, Services, Brief, Funding history, the margin-history callout and Studio cohorts skip only those years. The scope line describes the 2024 filing, for example "2024 filing linked to 3 current directory sites", and gives the reason for any withheld year. See "Scope by filing year" below.
- **Five-year outlook.** Directory names now include only covered sites. Each row has `scope` (campus or consolidated) and `withheld`. The downloaded CSV adds `site_scope` and `withheld_sites`. The financial universe, models and the 127 exact certificate matches are unchanged. Exact matches that cover a site: 126. The 7002002 filing stays in the outlook as Mount Sinai Beth Israel with no assigned site.
- **Statewide Studio figures for 2024.** Linked certificates fall from 127 to 126. Net patient revenue goes from $101,159,603,588 to $100,613,471,241, and the service balance from −$18,230,185,576 to −$17,932,851,522. Service losses with known income go from 115 to 114, operating losses from 51 to 50, and net losses from 46 to 45. All of this is the 7002002H filing leaving the linked set. Across 2010 to 2024 the certificate-years fall from 1,881 to 1,866 (7002002H in each of 15 years). County cohorts can now include certificates whose out-of-county site had not yet opened, or had filed separately, in that year. The named directed-rate views fall from 42 to 41, because PFI 15897 no longer inherits Montefiore's schedule. `accounts.json` still holds 127 filings. The Accounts and Sustainability views say how many link to a current site.
- **Atlas dashboard (added 2026-12-25).** `web/atlas.js` had its own copy of the current-certificate join, so profiles, comparisons, briefs, income changes and the workbook showed another hospital's filing at 42 sites for 387 site-years. The page now embeds the same `links.js`. It leaves out withheld years, says why, and labels each filing with that year's own site count. The workbook lists the withheld years for each site. `tests/atlas_filings.cjs` opens all 218 profiles and compares every filing shown with `financial_links.csv`.
- **Sustainability and Payer mix (added 2026-12-25).** The first version missed these two views. For 31 sites that joined a certificate later, they still showed the other hospital's filings for the earlier years. Example: Brooklyn Methodist (PFI 1306) in 2020 showed NewYork-Presbyterian's −$539,848,122 operating result. Both views now leave out withheld years and give the reason. The statewide portfolio keeps every filing, so its totals do not change. A filer with no current site is shown as text, because its link opened `site=undefined`.

## Medicare provider links (added 2026-12-25)

The Medicare provider number (CCN) had the same root cause. The published join copies the CCN in the 2023 ICR filing of each site's **current** certificate. Star ratings, patient surveys, readmissions, emergency department times and cost reports all follow that number.

- **Seven hospitals showed another hospital's Medicare data.** St. Anthony, Port Jervis, Good Samaritan (Suffern) and HealthAlliance showed Westchester Medical Center's 2 stars and $1.9 billion in net patient revenue. CMS rates them 4, 2, 3 and 1, and St. Anthony's own report shows $83.5 million. NYU Langone Suffolk, the St. Charles campus and Unity Specialty Hospital had the same problem.
- **One site opened too late.** PFI 15897 opened on 2025-12-18 but showed Montefiore's FY 2024 report.
- **Twenty hospitals had no Medicare data.** Nearly all are critical access hospitals, which the ICR source leaves out.

`python -B -m census_explorer.medicare_links` tests every link offline on evidence that belongs to the site: its street address or phone in the CMS hospital directory (August 2026), the provider number in the filing of the certificate it used in 2023, and an FY 2024 cost report. A correction needs a location and a period. The audit fails when a site's own evidence points to another provider and nobody has reviewed it. Reviewed entries are in `config/medicare_links.json` and the result for all 218 sites is in [medicare_links.csv](evidence/medicare_links.csv).

| Result | Sites |
|---|---:|
| Confirmed | 178 |
| Corrected | 7 |
| Added | 20 |
| Withdrawn | 1 |
| Not linked, with a reason | 12 |

Mount Sinai Brooklyn stays on 330169. Its state filing has used that number in every year checked (2016, 2018 and 2020 to 2023), so the Beth Israel provider report covers both campuses. This differs from the state filings, which are separate.

`links.js` carries the 28 changed links and applies them in both the Atlas and Intelligence. `tests/atlas_medicare.cjs` opens all 218 Atlas profiles and compares the provider, number of linked sites, star rating and cost report with the table.

## Comparison and scorecard pages (added 2026-12-25)

These two older pages had their own copy of both joins. For the adults and pediatrics discharge table alone, 371 yearly payer totals at 41 hospitals came from another hospital's filing. Their scripts are now in `web/` and load `links.js` first. A site with any withheld year gets its own reporting key, so those years read as withheld. A peer median counts each filing once, whichever site it is read through. The number of possible peers counts each certificate once, plus each hospital whose filing is withheld that year, because it filed elsewhere. A site that had not opened isn't counted, even when its withheld reason is another one: `links.js` lists opening years separately. The number doesn't depend on the starting hospital. The scorecard lists a member under a certificate only in the years the review allows, and says whether a missing member's filing is withheld or the site had not opened. `tests/comparison_links.cjs` checks every hospital and year against both evidence tables.

## Systems page (added 2026-12-25)

The "current directory" view added up filings by each member's current certificate. Its totals were computed by the archived generator, so earlier years left out members that filed separately, and Mount Sinai included Beth Israel's filing. The page now adds up the published filing tables itself, using `links.js`:

- A filing counts once, and only if it covered a member that year and no current directory site outside the system.
- A member whose filing is withheld counts as expected but adds nothing, so coverage shows as partial. A member is not expected in years before its HFIS opening year, whatever its withheld reason. Four older hospitals are expected in every year, because the review records their own filings before the date HFIS gives: Cobleskill (10216), Alice Hyde (15485), Wyoming County (15620) and Claxton-Hepburn (15684).
- The membership evidence says why a filing is withheld.

Without the review, the same calculation gives all 9,625 published totals exactly. With it, 252 change. The coverage text, such as "4 of 7 filing entities", changes in 3,685 more. For adults and pediatrics discharges, 21 of 375 change, in four systems: Mount Sinai (14 years), University of Rochester (3), Montefiore (2) and Trinity (2). `tests/comparison_links.cjs` checks both. The view by AHRQ edition links filings by year and is unchanged.

## Scope by filing year

The first version of this change (`1a65af6`) labelled every year of a site's history with the 2024 count of sites on its certificate. Codex's review found that count differs from the year's own coverage in 281 covered site-years, across 35 sites and 21 certificates. In 127 of them the label changed between one site and several. An independent recount from `financial_links.csv` gives the same four numbers. These are scope labels, not dollar errors: the filings and amounts shown were already the period-valid ones.

Examples: Stony Brook (5151001H) covered one current site to 2017, two in 2018 and 2019, and three from 2020. Arnot Ogden (0701000H) was the only covered site to 2019, because St. Joseph's (PFI 118) filed separately.

The fix:

- `links.js` now carries `sites[certificate][year]`, the count of covered current sites for each filing year, generated from the CSV. `AtlasLinks.describe(site, certificate, year)` labels one year, and `AtlasLinks.changes(certificate, 2010, 2024)` lists the runs when the count changes.
- Overview, Finance, Services and the brief describe the 2024 filing and, where the count changed, list the runs by year. The Finance history, the annual chart table and the Services history have a "Linked sites" column for each year, or "Withheld". The brief's Filings sheet has a "Linked current sites" column.
- Margin alerts on the Signals tab list only the sites the alert year's filing covered.
- The five-year page is 2024 only. Its wording now says "2024 filing linked to 1 current directory site (a directory match, not proof of campus-only amounts)".

Regression tests: `test_browser_site_counts_are_per_filing_year`, `test_current_count_misstates_history` (281, 35, 21, 127) and the year-labelling test in `tests/js/hospital-links.test.js`.

## Limits and open questions

- Brooklyn's own 7001041H filings, and the other separate filings, are **not** attached to the sites. Attaching them needs a dated HFIS certificate history or another period-valid identity record, as the project rules require. This is an owner decision.
- Evidence for 208 uses the NY Medicaid rate schedule name for code 1401002 ("Golisano Childrens Hospital of Buffalo", rate00 and rate01). Evidence for 989 (HealthAlliance) uses two predecessor certificates. Both deserve independent confirmation against HFIS history.
- The Behavioral Health Center is withheld, not shown with a disclosure. In 2023 and 2024 it was part of the Beth Israel certificate, but it is a small part of that filing.
- Fiscal years are approximated by filing year for the opening-date rule. Sites that opened during a filing year are treated as covered for that year.
- The published `atlas.html` keeps the old join until a release is approved. It does not need the private December export: the current source and the records already in the published page rebuild it, and `hospital_preview` does this. The peer tables list each filer or provider under its own identifier.
- 12 confirmed Medicare links rest only on the 2023 filing of the site's certificate, with no address, phone or year-specific filing of the site's own. All are campuses of the provider named, such as URMC Strong West under Strong Memorial. They have a blank `location` and `state_filing_2023` in `medicare_links.csv`.
- Twelve sites stay without a Medicare link, each with its reason on the page. Five have an FY 2024 cost report under a likely provider number, but the CMS hospital directory in the release has no matching address to confirm it.
