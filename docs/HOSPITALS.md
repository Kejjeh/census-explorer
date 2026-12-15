# New York Hospital Atlas

The [December 12, 2026 release](https://github.com/Kejjeh/census-explorer/commit/cbadae030766a6563163c81d77c20e5b3592936a)
includes the [Atlas home](https://kejjeh.github.io/census-explorer/hospitals/),
the directory, measure map, hospital comparisons and system trends.
The release records `58ddeb5+dirty` as its site source. That commit alone
lacks 108 files and seven working-tree changes used by the project. The
recovered source starts at `d5266d2`. The audit at `3edaa27` added verification,
corrected the build totals and included the map preview in the digest catalog.

## Reproduce the December 12 release

Use a clean Git checkout with Python 3.11+ and Node 24 for browser logic tests.
Keep the release inputs separate from source refreshes. When using the
offline handoff, clone the source bundle and extract the input ZIP at
the root of the new checkout. The ZIP supplies the first three rows.

```powershell
git clone Atlas-source-2026-12-12.bundle atlas-review
python -m zipfile -e Atlas-inputs-2026-12-12.zip atlas-review
Set-Location atlas-review
```

| Location | Required contents |
| --- | --- |
| `data/census-release-pinned/` | The 53 processed ACS files listed in [the input checksums](acs5_2023-release-ddac376b-inputs.sha256) |
| `artifacts/review/hospital-linkage/registry/` | The enriched live `index.json`, `registry.json` and `certification.json` from retrieval `hospitals-20261212T234725+0000` |
| `registry/peers/` inside the linkage directory | The reviewed `index.json` and its 380 named slices from 30 datasets. Unlisted cache files are unnecessary. |
| `../pages-hospitals-dec12-release/` | For comparison only, a separate checkout of `cbadae0` with original bytes. Use `core.autocrlf=false` when checking out this reference. |

From the source root, run each command after the preceding check passes.
For an external input directory, pass the same `--data-dir` and `--hospitals`
paths to both the input check and the site build.

```powershell
git status --short --branch
python -B -m census_explorer.verify_atlas inputs
python -B -m unittest discover -s tests -t .
node --test tests/js/hospital*.test.js
python -B -m census_explorer.cli site build --base /census-explorer/ --data-dir data/census-release-pinned --hospitals artifacts/review/hospital-linkage/registry --out artifacts/review/census-explorer
python -B -m census_explorer.verify_atlas compare ../pages-hospitals-dec12-release artifacts/review/census-explorer
```

The tests use local fixtures, including HTTP servers on loopback. The static
build and verification need no network, DuckDB or pdfplumber. Missing the peer
catalog would produce a directory-only build. The input check catches that
before the build. The explicit retrieval commands below are for refreshing
the inputs and cannot guarantee another copy of a historical release.

The repository includes the dated capacity and Medicaid extracts, CMS archive
slices, SPARCS annual aggregate queries and responses, AHRQ linkage files for
six vintages, and the reviewed mappings and checksums under `config/`. Keep
their original bytes. The checkout attributes preserve the different line
endings used by the providers and by the reviewed web assets.

### Verified output

The clean Windows build at `3edaa27` produced 2,099 distinct files and
518,755,609 bytes. The reference checkout matched all 2,099 Git objects
for the Pages release. The rebuild matched 2,096 files byte for byte,
including every one of the 1,968 files under `data/hospitals/`. The census
snapshot remains `ddac376b20c21661b0b92e02bd82435de7851f3d8a5112b50e7b9bb66fb7f60c`.

| File | Permitted difference |
| --- | --- |
| `data/manifest.json` | Build time and clean site commit. The census and hospital source revisions remain unchanged. |
| `index.html` | Embedded manifest checksum only |
| `data/digests.json` | Replacement checksums for the two files above and a new checksum for the unchanged `hospitals/map.svg` |

The verifier checks the published digest catalog against its pinned SHA-256,
checks the SVG separately, and checks both file inventories and payloads.
It reconstructs the three allowed differences and rejects any other change.
Matching this release establishes reproducibility. It does not independently
validate every source record or imply current ownership.

### Interpretation and browser checks

- The finder lists 218 hospitals and divisions. Search `00818` to open Saratoga
  Hospital. The directory also contains 1,356 extension sites. A missing point
  stays in the list. The measures map uses a selected measure and period.
  **See the full facility map** returns to the directory.
- A fresh system comparison starts empty. A
  [shared comparison](https://kejjeh.github.io/census-explorer/hospital-systems.html?system=HSI00000019&peer=HSI00000711&basis=fixed&source=sparcs&year=2024)
  restores Albany Med and Mount Sinai. Fixed membership uses the reviewed
  directory roster. Dated membership requires evidence from the selected
  AHRQ edition, with gaps between available years.
- HFIS PFIs describe sites, Medicare CCNs describe reporters, and audited ICR
  certificates can cover several campuses. Keep the service-specific ICR total
  separate from the SPARCS inpatient discharge count. The five groups are
  commercial, other government, Medicaid, Medicare and other. Omitted payer
  lines and reported zeroes have distinct meanings.

## Original directory design

The first phase introduced two kinds of records.
- **HFIS sites.** Hospitals and their extension sites, as licensed by the
  New York State Department of Health (NYSDOH) and published in its Health
  Facilities Information System (HFIS). Keyed by the HFIS site identifier,
  `fac_id`.
- **CMS reporting entities.** New York's Medicare reporting entities, from
  the Centers for Medicare & Medicaid Services (CMS). Keyed by the CMS
  Certification Number (CCN).

The two are kept apart throughout.

## Milestone 1: the HFIS directory

Project decision (2026-12-12): NYSDOH HFIS is the base directory, the default
map and the source of facility identity. This milestone rebuilds the phase 1
layer as a directory around that decision. It adds no maternity data and no
CMS performance data, and it does not change the census data.

- **Entry.** A "Hospitals" link in the census page's top bar opens the
  directory at `#hospitals`. Each profile has its own address,
  `#hospitals/site/<fac_id>`, so a profile can be linked and Back returns to
  the previous one. Census share links (`#view=…`) are unaffected. The link
  shows only where the layer is offered (a static copy that carries the
  registry, or the local service with live census data).
- **Roles** (registry schema 3, `site_role`). From the published type and
  main-site link only:
  - `hospital`: Hospital, Critical Access Hospital or Rural Emergency
    Hospital that lists no other hospital as its main site;
  - `hospital_division`: a hospital whose `Main Site Facility ID` names
    another hospital in the registry;
  - `extension`: every hospital-operated extension type.
  Each main site lists `linked_divisions` and `linked_extensions` (fac_ids,
  as published). Two new checks fail the build if the roles do not partition
  the sites, or if any published main-site link is missing from its main site.
- **Defaults.** The directory, map and CSV open on hospitals (main hospitals
  and divisions). "Include extension sites" adds the extension sites. Every
  count names its set ("218 of 218 hospitals match …"; "1,574 of 1,574 sites
  match, extension sites included …"). Role, type, county and ownership
  filters combine with it. Divisions are drawn as hospitals with a dashed ring.
- **Profiles.** A main site's profile lists every linked site under
  "Hospital divisions" and "Extension sites", each with its fac_id, type,
  address and map status, and each links back. There is no cap on the list.
  Certified bed records show the HFIS Certification release date
  (`dates.nys_certification`) beside each record's own effective date; they
  are never totalled.
- **CMS.** A hospital with no CMS candidate reads "No CMS record linked" and
  stays in the directory. The CMS reporting-entity list keeps its own tab and
  count, and is never counted as HFIS sites or drawn on the HFIS map.
- **CSV.** New columns `site_role`, `linked_division_fac_ids` and
  `linked_extension_fac_ids`. The map status, reason and published
  coordinates stay as in phase 1.
- **Acceptance journey.** `tests/acceptance/directory.mjs` (live builds only;
  `--rehearsal` runs it on fixture data under a SYNTHETIC REHEARSAL title). By
  default it follows HFIS site 1, Albany Medical Center Hospital: 14 extension
  sites and 1 division (site 2). It also picks the first withheld point among
  the linked sites, else in the same county, and records its ID.
- **Rebuild needed.** A registry built before schema 3 is refused by the page.
  Rebuild offline from the existing retrieval with
  `python -m census_explorer.cli hospitals build`.

## Sources and the releases used

All sources are keyless and public. They are retrieved only by
`python -m census_explorer.cli hospitals fetch`.

| Key | Dataset | Publisher | Release used | Rows |
| --- | --- | --- | --- | --- |
| `cms_general` | [Hospital General Information](https://data.cms.gov/provider-data/dataset/xubh-q36u) (`xubh-q36u`) and its [data dictionary](https://data.cms.gov/provider-data/sites/default/files/data_dictionaries/hospital/HOSPITAL_Data_Dictionary.pdf) | CMS | released 2026-08-13, modified 2026-07-22 | 5,419, of which 192 are in NY |
| `cms_footnotes` | [Footnote Crosswalk](https://data.cms.gov/provider-data/dataset/y9us-9xdf) (`y9us-9xdf`) | CMS | released 2026-08-13, modified 2025-09-18 | 32 |
| `nys_general` | [Health Facility General Information](https://health.data.ny.gov/d/vn5v-hh5r) (`vn5v-hh5r`) | NYSDOH | rows updated 2026-09-01T12:21:17Z | 5,992 |
| `nys_certification` | [Health Facility Certification Information](https://health.data.ny.gov/d/2g9y-7kqm) (`2g9y-7kqm`) | NYSDOH | rows updated 2026-09-01T12:18:03Z | 45,371 |
| `locality` | [NYS Locality Hierarchy with Websites](https://data.ny.gov/d/55k6-h6qq) (`55k6-h6qq`) | NYS ITS | rows updated 2023-03-06 | 1,605 |
| `open_ny_terms` | [Open NY Terms of Use](https://data.ny.gov/download/77gx-ii52/application/pdf) (PDF) | New York State | as retrieved | — |

The retrieval used here is `hospitals-20260925T212532+0000`. Its 12 artifacts
are under `data/raw/hospitals/20260925T212532+0000/`, which is git-ignored and
never overwritten. `verify manifests` re-hashes them.
- The first retrieval, `hospitals-20260925T174343+0000`, is kept, but builds
  refuse it: it predates the pinning of the retrieval configuration (see
  below), and the configuration was edited after it.
- Its data files are byte-identical to the new retrieval's, except the
  Locality Hierarchy. That export holds the same 1,605 rows, in a different
  order: the Socrata export order is not stable. Nothing built depends on
  row order.
- Registry counts are unchanged between the two retrievals.

**Terms.**
- The NYS datasets declare no license. Their Socrata metadata names NYSDOH, or
  NYS ITS for the Locality Hierarchy, as the attribution, and the Open NY
  terms are archived with the retrieval.
- The CMS metadata declares `accessLevel: public` and has no license field.
  No dataset-specific CMS terms page was found.
- The interface credits each source and states its date.

## What every retrieval checks

Retrieval stops, and keeps nothing, if any check fails. Files are staged in a
`.partial` directory and renamed only once all checks pass.

- **Schema drift.** The CSV header must equal the header in
  `config/hospitals.json` exactly, in the same order.
- **Truncation.**
  - The number of rows in each complete CSV export must equal the provider's
    count API.
  - The NY subset is also counted by the provider and must match the local
    count: `state = NY` in the CMS datastore (192 = 192), and the
    hospital-family types in Socrata (1,743 = 1,743).
- **Safe addresses.** The CMS download addresses come from the CMS metadata
  and must be https on `data.cms.gov`. Documents must begin with `%PDF`.

## Provenance of every build

- **Retrieval configuration.** `config/hospitals.json` holds only what
  retrieval checks: sources, expected headers, documents, and the
  hospital-family types the provider counts. Its SHA-256 is pinned in each
  manifest. That hash is taken over canonical JSON, so line endings and key
  order do not change it. A build refuses a retrieval whose configuration has
  changed since, or that records none, and says how to retrieve again.
- **Transformation rules.** County aliases, NY bounds, the certification note
  and links are in `config/hospital_rules.json`, with a `rules_version`. The
  canonical SHA-256 of the rules (`rules_sha256`) is recorded in:
  - `registry.json`, `certification.json` and `index.json`;
  - the published `data/manifest.json`;
  - every CSV row.

  A changed rule therefore always shows up as a different `rules_sha256`
  under the same retrieval. The build here is rules v1, `ddad50c2…`.
- **Paired outputs.** `hospitals build` writes `index.json`, holding the
  SHA-256 of `registry.json` and `certification.json` and their shared
  retrieval, rules, mode and schema.
  - `site build`, the local service and `hospitals report` refuse any file
    that does not match the index, or any pair that disagrees on these.
  - The page refuses a certification file that does not belong to the
    registry it loaded.
- **Data mode.** Only the real network fetcher produces a `live`
  retrieval. An injected fetcher, such as the tests' fake, always produces
  `fixture`.
  - Unknown modes are refused.
  - `site build` refuses hospital data whose mode differs from the census
    build's, so live census figures are never published beside synthetic
    hospital records.
  - For any non-live registry, the page shows a SYNTHETIC HOSPITAL DATA
    banner, heading and map note, and names the CSV `hospital-sites-SYNTHETIC-…`
    with a `data_mode` column.

## Data contracts

- **Identifiers.**
  - The HFIS site ID (`fac_id`, "Site specific facility identification
    number") and the CCN are both kept as text.
  - CCNs are not all numeric: VA hospitals have CCNs such as `33009F`.
  - No CCN is assumed to equal a `fac_id`.
- **One site per `fac_id`.**
  - HFIS General repeats a site once per operator or cooperator: 164 IDs
    appear on more than one row.
  - The 1,743 hospital-family rows describe **1,579 sites**. Site-level
    fields agree across repeats: 0 conflicts.
  - **Conflicts fail closed.** If repeated rows disagree on any site-level
    field, the build stops and names each fac_id, field and value. No value
    is chosen by row order. Site-level fields are: name, type, address,
    city, ZIP, county code and name, coordinates, main site, operating
    certificate, phone, regional office and open date.
  - Operators, cooperators and ownership types are kept as sorted lists. A site
    with more than one ownership type is filtered under "Listed with more
    than one ownership type" (none in this release).
- **Hospital family.** The dataset's own metadata says it holds hospitals and
  extension clinics, but it holds 23 facility types.
  - **Hospitals** (218): Hospital, Critical Access Hospital, and Rural
    Emergency Hospital. 69 of them list another hospital as their main site;
    these are divisions.
  - **Extension sites** (1,361): hospital, school-based, mobile and CAH/REH
    extension clinics, and off-campus emergency departments.
  - **Excluded:** the other 13 types (4,249 rows), counted by type in the
    coverage report.
- **Main-site links.** Each link is shown as HFIS lists it, never inferred.
  All 1,361 extension sites name a main site in the registry.
- **Certification rows.**
  - Kept row for row in `certification.json`, keyed by `fac_id`, and never
    joined onto site rows. 10,470 rows belong to registry sites.
  - Beds: each Bed row is kept whole on its site (`certified_beds`) and in
    the CSV (`certified_bed_records_json`, one CSV row per site). Each record
    holds the category, the count or `null` with a note, the raw value, the
    sub type, the raw and parsed effective date, and a date note. Records
    are never added up. They are certified beds, not staffed, available or
    occupied beds, and not current capacity.
  - In this release, all 1,136 bed rows are "Permanent" with whole counts,
    no site repeats a category, and 19 bed rows carry the conversion date.
    The other cases are exercised only by the fixture tests: the same
    category with another sub type or date, a missing or non-numeric count,
    and an unparseable date.
  - Services: the measure value of the 7,142 service rows with a blank sub
    type is 0. That contradicts the dictionary's "Count of bed or service
    unit", so service measures are not shown as counts.
  - Dates: effective dates of 2008-12-30 are flagged: 1,921 certification
    rows for registry sites, beds and services together. NYSDOH
    documents that date as the system-conversion default, so the true date
    is unavailable.
  - Of the rest: 34,897 rows belong to non-hospital facilities. 4 rows name
    IDs that are absent from HFIS General (`399`, `4791`); they are reported,
    not dropped silently.
- **Counties.** HFIS county codes are NYSDOH gazetteer codes (for example New
  York = 7093), not FIPS.
  - FIPS come from the Census Bureau's own county list: `NAME` and `GEOID`
    from the GENZ2023 county file. That file is checked against its ACS
    geography manifest before use.
  - One reviewed alias applies: HFIS "Saint Lawrence" = Census "St. Lawrence".
    All 61 HFIS county codes match; Hamilton County has no site.
  - The Locality Hierarchy is a cross-check only. **It gives St Lawrence the
    FIPS 36099, which is Seneca County's code** (St Lawrence is 36089). This
    is reported, and that code is never used. Using the Locality Hierarchy
    alone would have put every St Lawrence site in Seneca.
- **Locations.**
  - Only the published coordinates are used. NYSDOH says they are
    "Geo-coded to mailing address".
  - 1,565 sites are located. 14 have no coordinates; they stay in the
    directory and the CSV with the reason.
  - Each located point is checked against the Census county shapes:
    - 1,517 fall in the listed county;
    - 48 fall in another county. For example, HFIS 15716 (SJEH Mobile
      Health Van) is listed in Albany; its address is in Far Rockaway, and
      its published point lies in Queens.
- **Map contract** (`map_status`, registry schema 2).
  - **County filters** use the county HFIS lists, as published. It is never
    relabelled, even when the address or point suggests another county.
  - **The map** draws a site only when its published point lies inside
    that listed county (`mapped`, 1,517 sites).
  - **Sites not drawn** stay in the directory and the CSV with a
    controlled status and a sentence:
    - `not_mapped_county_conflict` (48): the point lies in another county.
      The table says, for example, "Not mapped: published point is in Queens
      County, not the listed Albany". The details name both counties and the
      FIPS code. The CSV carries `hfis_county_name`, `county_fips`,
      `point_county_fips`, `point_county_name`, `map_status`, `map_reason`
      and the published coordinates.
    - `not_mapped_no_location` (14): no usable coordinates.
    - `not_mapped_county_unverified`: the point is not in exactly one
      county shape (none in this release).
  - The directory summary and the map note count four groups separately:
    drawn, outside the mapped area, point outside the listed county, and
    no location. Both say that points are NYSDOH geocodes of each site's
    mailing address.
  - The coverage report lists all 48 sites with both counties.
  - **Why not draw them?** Drawing a conflict site under a county filter
    puts a mark somewhere the filter says it is not. Filtering it by the
    point's county would silently relabel the source. Neither value is
    corrected, and nothing is geocoded.
  - Statewide, the journey checks that the markers are exactly the 1,517
    `mapped` sites.
- **CCN → HFIS address candidates.** The base registry compares addresses. The optional
  audited cost-report build described below supplies a separate, dated certificate-to-provider relationship.
  - One documented rule generates candidates: exact equality of the
    normalized street address and the five-digit ZIP. Normalization is:
    upper case, punctuation removed, and a listed set of street-word
    abbreviations.
  - Name-word overlap is shown next to each candidate as a review aid only;
    it plays no part in the rule.
  - Results for the 192 NY CCNs:
    - **126 candidate**: exactly one HFIS hospital, which no other CCN
      shares.
    - **2 ambiguous**: 330166 and 330801 both point to HFIS 111.
    - **64 unresolved**: 9 VA, 1 DoD, 28 psychiatric (OMH-licensed hospitals
      are not in HFIS), 3 critical access, 1 rural emergency and 22
      acute-care hospitals. Examples: an address
      with a mail code, an intersection, a PO box.
  - Address candidates always retain their review status. Outcomes belong to a reporting entity.
  - An extension site that shares a CCN's address is evidence only. It is
    marked `role: same_address_extension_site`, and the page shows "same
    address only; not a candidate". Only an HFIS hospital can be a
    candidate. (15716 shares its address with CCN 330395, whose candidate
    is HFIS 1635.)
- **CMS ratings.**
  - Shown only on the CMS entity, as published: 136 rated, 56 not available.
  - "Not available" always carries the CMS footnote text: 36 footnote 19,
    17 footnote 16, 2 footnote 5, 1 footnote 22.
  - There are no composites, averages, rankings, recommendations or access
    scores. No census margin of error is applied to CMS data.
- **Dates.** CMS, NYSDOH and ACS dates are stated separately on the page.
  Nothing attributes population to any site or tract.

## Commands

```bash
python -m census_explorer.cli hospitals fetch      # LIVE, explicit; keyless
python -m census_explorer.cli hospitals build      # offline: verifies the manifest, writes data/processed/hospitals/
python -m census_explorer.cli hospitals report     # offline: prints counts, checks and reports
python -m census_explorer.cli verify manifests     # offline: re-hashes every cached artifact
python -m census_explorer.cli serve                # the layer is under the map; off by default
python -m census_explorer.cli site build --base /census-explorer/ \
  --data-dir data/release-acs5_2023 --hospitals data/processed/hospitals --out <dir>
```

`site build` without `--hospitals` is exactly the census-only build.

**Building with `--hospitals`:**
- It adds `hospitals.js`, `data/hospitals/registry.json` and
  `data/hospitals/certification.json`.
- Both data files are digested, and the page checks them before use.
- They are not part of the census snapshot. A build with them keeps the
  published snapshot `ddac376b…`, and every census data file stays
  byte-identical to the published candidate. The files that differ are
  `app.js`, `app.css`, `static.js`, `index.html`, `data/manifest.json` and
  `data/digests.json`.

### Refreshing HFIS independently of CMS

To refresh the New York files using an existing CMS release, supply its local
hospital retrieval manifest explicitly. For example, a checkout with the
September 26 retrieval and its raw artifacts can run:

```sh
python -m census_explorer.cli hospitals fetch --reuse-cms-from hospitals-20260926T011722+0000
python -m census_explorer.cli verify manifests
python -m census_explorer.cli hospitals build
```

This fetches and validates the New York sources and terms. It copies the
original CMS data, metadata and dictionary after checking their hashes,
sizes, source identity, mode and configuration. The new manifest records
the earlier CMS manifest, release and original retrieval timestamps. A
regular fetch still refreshes every source. A first checkout needs a complete
prior retrieval to use the reuse option.

### December 2026 independent refresh

The December 12 review used the December 7 HFIS General file and December 8
Certification file. The full fetch encountered an HTTP 403 at the CMS metadata
endpoint on the review machine. The explicit refresh above retained the
verified August 13 CMS files and their original dates. The resulting
`hospitals-20261212T233801+0000` manifest and all seven other local manifests
passed verification. Counts apply to that release.

| Item | Count |
| --- | ---: |
| HFIS hospital-type sites | 218 |
| HFIS extension sites | 1,356 |
| Sites with county-checked map points | 1,518 |
| Sites withheld for a conflicting county | 47 |
| Sites without coordinates | 9 |
| Certification rows for registry sites | 10,460 |
| Bed records for registry sites | 1,136 |
| Supplemental CMS NY entities (August release) | 192 |

Albany Medical Center Hospital (HFIS 1) has 14 extension sites and one
hospital division, South Clinical Campus. Its certification lists 13 bed
records and 46 services. The county-filter and CSV browser checks and the
390 px keyboard journeys passed with real data in the local app and static
preview. The first parallel desktop local check timed out while loading;
a standalone rerun passed. These checks cover the existing census map overlay.

The static review build used all 53 published Census input hashes in
`docs/acs5_2023-release-ddac376b-inputs.sha256`. It preserved all 104
published Census data files byte for byte. The preview is a local artifact.

## Historical September candidate

This candidate is built at code `3b8d965` against the pinned census release
that produced the published snapshot. Nothing was pushed to `gh-pages`.

| | |
| --- | --- |
| Census input | `data/release-acs5_2023/` in the implementer's environment. This is the processed 2019-2023 ACS release built at `efc9ea1` from `observations-summary-file-acs5_2023-20260924T033904+0000` (with the metadata, geography, roster and reconciliation manifests listed in its `dataset.json`). `dataset.json` SHA-256 is `7eae2f74…`. All 53 input files are listed in `docs/acs5_2023-release-ddac376b-inputs.sha256`. |
| Hospital input | Retrieval `hospitals-20260925T212532+0000`, rules v1 `ddad50c2…`, registry built at `3b8d965`. `index.json`: `registry.json` `c09c8373…`, `certification.json` `7fc3fd5b…`, schema 2, live. |
| Command | `python -m census_explorer.cli site build --base /census-explorer/ --data-dir data/release-acs5_2023 --hospitals data/processed/hospitals --out artifacts/hospital-candidate-3b8d965/census-explorer` |
| Candidate | 116 files. `data/digests.json` `ecb4971b…`. All 114 digests and all 107 in-page digests match. Inventory equals files. `FILES.sha256` `1a38254e…` (copied to `docs/hospital-candidate-3b8d965.sha256`). Tarball `03eb6972…` (3.5 MB). |
| Snapshot | `ddac376b20c21661b0b92e02bd82435de7851f3d8a5112b50e7b9bb66fb7f60c`, the published one. |
| Provenance in `data/manifest.json` | `code_revision` `efc9ea1`: the census data build's revision, unchanged, and also in `status.json` and the page footer. `site_code_revision` `3b8d965`: new, the code that wrote the site. `hospitals.code_revision` `3b8d965`. |

**Continuity with the publication.** Compared file by file against
`origin/gh-pages` `eb96a10`, extracted with `git archive`:
- **107 of the 113 published files are byte-identical**, including **all 104
  census data files** (every file under `data/` except `data/manifest.json`
  and `data/digests.json`).
- 6 files differ: `app.css`, `app.js`, `static.js`, `index.html`,
  `data/manifest.json` and `data/digests.json`.
  - `data/manifest.json` differs only in `generated_at`, `site_code_revision`
    and the new `hospitals` section.
  - `index.html` carries the same snapshot. Its in-page digests add the two
    hospital files.
- 3 files are new: `hospitals.js`, `data/hospitals/registry.json` and
  `data/hospitals/certification.json`.
- The census-only build from the same input and code gives the same result
  without the two hospital data files.
- Share links made on the publication therefore open on the candidate.

**What another checkout can and cannot reproduce.**
- The census release is identified by its retrieval manifests and
  `dataset.json`. A checkout that built its census data from another
  retrieval has different `dataset.json` and `status.json` bytes, and so a
  different snapshot. The reviewer's checkout, for example, gives
  `bb4b31d6…`.
- Its estimates can still be identical: the publication before this one
  matched 103 of 113 files across the two retrievals.
- To check census continuity without the implementer's processed release,
  compare the census data entries of `docs/hospital-candidate-3b8d965.sha256`
  against the published files. Each `census-explorer/data/…` line, other
  than `manifest.json`, `digests.json` and `data/hospitals/`, should equal
  the SHA-256 of the same path on `gh-pages` `eb96a10`.
- Reproducing the candidate byte for byte needs `data/release-acs5_2023/`.
  Its 53 file hashes are in `docs/acs5_2023-release-ddac376b-inputs.sha256`,
  but the files are git-ignored. They can be handed over through a channel
  the reviewer authorizes.

## Evidence

**Offline, on synthetic fixtures.** No row in these tests describes a real
hospital. These are the implementer's runs at `3b8d965`.
- `python -B -m unittest tests.test_hospitals`: 45 tests, OK.
  - This round added the reviewed pattern: a fixture site listed in Albany,
    with its published point in another county, sharing a CMS entity's
    address. The tests check that the source county and coordinates are
    kept, the map status and reason, the coverage list, the per-site map
    statuses, and that the extension site is evidence, not a candidate.
  - The previous round added:
  - a conflicting address, in either row order, with both values in the
    error;
  - conflicting coordinates, county code, county name, main site and name;
  - a fully reversed input building an identical registry;
  - changed family types or sources refused, and an unpinned retrieval
    refused;
  - changed bounds and aliases changing the output and the recorded
    `rules_sha256`, and a rules hash that ignores line endings;
  - index round trip, an independently modified file, a mismatched pair,
    and unknown modes;
  - a tampered registry refused by `site build` and by the service;
  - live census with fixture hospitals refused by `site build`;
  - every bed record kept whole, including a second sub type and date, a
    missing count, a non-numeric count, an unparseable date and a
    conversion date.

  The earlier tests cover:
  - IDs with leading zeros and letters;
  - repeated rows becoming one site;
  - certification rows kept without fan-out;
  - beds never totalled;
  - the conversion-date flag;
  - invalid coordinates;
  - county FIPS from Census, and the reproduced Locality flaw;
  - candidate, ambiguous and unresolved CCNs, with no rating copied to a
    site;
  - footnotes, including an unknown code;
  - truncated exports, schema drift, reordered columns, NY- and
    family-count mismatches, and an unsafe download address;
  - a malformed CSV, a tampered cache and a tampered county file;
  - a duplicate CCN;
  - the local route;
  - the static build: snapshot stability and byte-identical census files;
  - mismatched registry files.
- `node --test tests/js/hospitals.test.js`: 13 tests.
  - New this round: a conflict site is never drawn under any map scope, the
    four plan counts always add up to the filtered list, and the table label,
    the summary sentence, and the CSV columns and coordinates are checked.
    An extension site's CCN is labelled "same address only".
  - Earlier: the bed-record JSON cell, the pairing check, the synthetic-data
    warning, and:
  - filters, and map/table/CSV parity;
  - CSV formula guarding;
  - unavailable ratings;
  - links limited to official https hosts;
  - escaping.
- Full suite: `python -B -m unittest discover -s tests -t .`, 523 tests, OK,
  3 skipped.

**Independent reviewer.** As reported by the reviewer, and separate from the
implementer's runs:
- **At `426e217`, Windows:**
  - full suite 521 tests, OK, 6 skipped; hospital JS 11/11;
  - a fresh keyless live retrieval `hospitals-20260926T011722+0000` and an
    offline registry build: all 11 reconciliation checks pass, 1,579 sites,
    192 NY CMS entities, 0 conflicts;
  - a local static build with 114/114 digested files matching;
  - census-only and hospital builds with identical census data bytes and
    the same snapshot, `bb4b31d6…`. This is not the published `ddac376b…`,
    because that checkout's census release comes from another retrieval.
  - The reviewer found the 15716 defect: listed in Albany, point in Queens,
    shown as "Mapped". The fix in this round has not yet been independently
    verified.
- **At `2fd0d2c`, Windows:** 508 tests, OK, 6 skipped.

**Live, on the real retrieval** `hospitals-20260925T212532+0000`, registry
built at `3b8d965`, headless Chromium. These are the implementer's runs. The
static target is **the release candidate itself**, served under
`/census-explorer/`. The command is `node tests/acceptance/journeys.mjs
--local http://127.0.0.1:8765/ --static http://127.0.0.1:8899/census-explorer/`.
All journeys passed: **221 checks, 0 failed**, local and static. The report
is kept with the candidate. New this round:
- In a county filter chosen to contain both an unlocated site and a conflict
  site (Oneida: 44 sites, 1 unlocated, 1 conflict), the map draws exactly
  the 42 sites whose point lies in Oneida. The summary states all four
  counts and the geocode wording.
- Statewide, the 1,517 markers are exactly the `mapped` sites.
- HFIS 15716 checks:
  - the table reads "Not mapped: published point is in Queens County, not
    the listed Albany";
  - the details give the published point and the reason;
  - the CSV row has `map_status` `not_mapped_county_conflict`, Albany
    36001, point county 36081 and the coordinates as published;
  - it is never drawn;
  - its CMS cell reads "330395 same address only; not a candidate";
  - the coverage report lists all 48 such sites.

Earlier checks, still passing:
- the registry is live data, with rules v1, and shows no synthetic-data
  banner;
- each CSV row's bed-record JSON equals the registry's records for that
  site, and no column is a total;
- the layer is off by default, and nothing hospital-related is requested
  before it is turned on;
- the registry loads with every reconciliation check passed;
- the CSV holds exactly the filtered records;
- an unlocated site shows "Not mapped: …" in the table, its reason in the
  details, and has no marker;
- an extension site links to its main site, and back;
- no rating appears on an HFIS site;
- a marker click opens a site without changing the census selection;
- CMS "Not available" shows footnote 16's text, and a rated entity shows
  "n of 5" with its Care Compare link;
- the ambiguous CCN is labelled ambiguous;
- turning the layer off restores the census map, table, legend, scope and
  address exactly;
- at 390 CSS px, keyboard only: toggle, search, filter, open a row
  (focus moves to the details), beds by category, and the CSV by Enter,
  with no horizontal overflow and focus never on the page body;
- the static copy made no request outside its origin.

**Stubbed responses, local service, implementer.** The registry and
certification responses were rewritten to `fixture` in the browser, because
no live-mode build can carry fixture hospital data. The checks passed:
- banner, heading and map note say SYNTHETIC HOSPITAL DATA;
- the CSV is named `hospital-sites-SYNTHETIC-…` and has `data_mode` fixture;
- a certification file from another retrieval is refused, and no bed or
  service is shown.

The script is in the implementer's scratch space and is not part of the
repository harness.

## Gaps in the September candidate

These observations refer to `3b8d965`. The December release adds shareable
hospital links, historical records and reviewed evidence as described above
and in the reporting sections below.

- **NYS Health Profiles links.** The profile site uses its own numbers, such
  as `/hospital/view/102911`, not `fac_id`. No page on it shows a PFI. The
  site links to the official A–Z list, not to each hospital's profile. A
  per-site link needs a reviewed crosswalk.
- **Care Compare links.** Each link is built from the CCN in CMS's own
  format. The site answers 200 for any identifier, so a link is not proof
  that a profile exists.
- **CCN candidates are unreviewed.**
  - The exact address rule is conservative: 22 acute-care CCNs are
    unresolved because of address wording.
  - A CCN can cover several campuses, and the rule finds at most the
    campuses at its own address.
  - A reviewed decision file would be the next step.
- **Hospital state is not in share links**, and share links do not restore
  the layer. The census share link is unaffected.
- **Published open dates are not shown.** Many read 01/01/1901. They are in
  the CSV as published.
- **Not covered:** NYS Office of Mental Health licensed psychiatric hospitals
  and federal hospitals, beyond their CMS rows. Also not covered: SPARCS,
  cost reports, historical snapshots, other states, staffed or available
  beds, travel time and service areas.
- **Footer revision.** The page footer and `status.json` give the census
  data build's revision (`efc9ea1`), not the page code's. Changing that
  would change the snapshot. The page code's revision is
  `data/manifest.json` `site_code_revision`.
- **Browsers:** Chromium only. There was no screen-reader pass and no
  physical device.

## Audited reporting relationships and quality measures

The optional December review build uses the cover-page operating certificate (class 282, line 11) and the hospital provider number (Exhibit 1, class 340, line 300) from each 2023 NY audited ICR. It preserves leading zeros. Component and subprovider rows, the statewide aggregate, and extension sites are excluded from site-to-report links. The year describes the evidence of the relationship. It cannot establish continuous ownership across subsequent years. Multiple reports may identify one CCN. Several HFIS hospitals may share a certificate. Each observation stays on the CMS reporting entity. Search accepts certificate, linked CCN, NPI and Medicaid ID in addition to the existing directory terms.

The NY inpatient Medicaid projection includes distinct provider ID, NPI, organization name and file date for the December 7, 2026 directory. It is included locally because the state refreshes the underlying listing. Multiple Medicaid billing IDs, additional NPIs and shared identifiers are retained. The link to Medicare uses the exact enrollment NPI, including additional NPIs linked by enrollment ID. No patient index is used.

Use these commands from the repository root after building the live HFIS registry. The first command retrieves pinned public files. The second reads the files locally and emits an independently checksummed registry. A source change stops the build. The JSON printed by the second command lists unmatched certificates and CCNs. The manifest in config/hospital_evidence.json records source URLs, digests and retrieval times. The underlying hospital registry carries its own release dates independently of the newer quality files.

```powershell
python -B -m census_explorer.hospital_evidence fetch --cache artifacts/review/hospital-linkage
python -B -m census_explorer.hospital_evidence build --cache artifacts/review/hospital-linkage --base data/processed/hospitals --out artifacts/review/hospital-linkage/registry
python -B -m census_explorer.cli site build --base /census-explorer/ --data-dir data/census-release-pinned --hospitals artifacts/review/hospital-linkage/registry --out artifacts/review/census-explorer
```

CMS readmissions and 30-day mortality are displayed as percentages for each measure's eligible population, with the published denominator, reporting window, comparison, bounds and suppression footnote. A missing row and a published unavailable result have distinct displays. Counts of rows include unavailable results. Additional measure families require explicit unit and population definitions.

Sources include [audited 2023 NY hospital cost reports and their data dictionary](https://health.data.ny.gov/d/779r-bx9s), [CMS hospital worksheet S-2](https://www.cms.gov/files/document/r23p240f.pdf), [CMS hospital enrollments and additional NPIs](https://data.cms.gov/provider-characteristics/hospitals-and-other-facilities/hospital-enrollments), [NY Medicaid provider listing](https://health.data.ny.gov/d/keti-qx5t), [CMS readmissions](https://data.cms.gov/provider-data/dataset/632h-zaca) and [CMS complications and deaths](https://data.cms.gov/provider-data/dataset/ynj2-r877). The [NY outpatient rate add-on tables](https://www.health.ny.gov/health_care/medicaid/rates/updates/2024/4-24_3-25_cah_sch_rate_add-ons.htm) separately publish operating certificate, Medicaid ID and NPI for participating providers. Their program and effective dates limit coverage.


### Audited reporting history, 2010–2024

The fetch and build commands above also cover all 15 annual audited ICR releases listed in the NYSDOH catalog as of December 12, 2026. The sources and SHA-256 checksums for every release and dictionary are in `config/icr_history.json`. The build checks each year's dictionary. It reads the operating certificate from the cover (282/11, text). For the hospital Medicare number it uses Exhibit 1 (690/1, text, in 2010 and 340/300, numeric, in 2011–2024). Identifiers remain strings. The statewide aggregate, components, and extra names listed without a filing do not count as individual reports. Index-only names are retained in the registry's annual source metadata.

The hospital directory has an annual archive of all 2,722 individual reports. HFIS hospital profiles show filings for the site's exact current certificate. CMS entity profiles show filings for that CCN. Profiles flag different verified identifiers in consecutive years. Missing years do not establish the start or end of an affiliation. A flagged 2024 Wyoming County Community Hospital filing has file identifier 6027000 and cover certificate 6027700H. It stays visible for review and cannot establish a relationship. The 2024 Carthage filing's cover reads 2238700C, which is preserved as filed. Historical reports do not backdate separate enrollment identifiers or transfer CMS outcomes to a campus. The existing site CSV and enrollment crosswalk use their labeled 2023 reference release.

The offline build also creates `NY-hospital-ICR-history.html` in the evidence cache. Open it directly to search every audited year, including organizations outside the present directory. A link ending in `#q=0101000H` opens a certificate search across years. Annual source links open the original NYSDOH datasets.


### Compare hospitals

Use **Compare hospital quality, payer mix and public records** in the published hospital directory. Choose a dataset and period, then select a measure, version and unit for peer comparisons. The peer median is unweighted across unique eligible reporting identifiers in the selected county and current HFIS ownership group. A shortlist and text restrictions control the displayed rows without changing that reference cohort. Current ownership describes the registry snapshot, including when filtering historical quality data. Historical IDs outside current HFIS are retained. Differences between hospitals are descriptive; use published intervals and source comparison flags. Records with an unavailable value, duplicate identifier within the identical measure/period, or disputed certificate remain visible and cannot enter the median.

Exhibit 32 class 4318 is acute adult/pediatric days excluding ALC and newborns. Class 4320 is acute adult/pediatric discharges excluding newborns. Other Exhibit 32 service lines, including psychiatric, critical access, newborn and rehab, use their own dictionary-defined day/discharge category and positive line 11 total. Shares are reported payer counts divided by that filing's total. Legacy classes without a published total are excluded. A positive total must reconcile exactly to all published nonnegative integral component counts. Omitted cells, zero/missing totals, and unreconciled totals never produce a numeric share. Distinct payer lines, including Medicaid managed care and FFS, are retained. Financial statement data uses Exhibits 23 and 26A. Separate NY Medicaid inpatient case-rate and exempt-unit/hospital tables retain each source column and reconcile the number of rows to every printed page.

Additional tables cover all years in the retrieved NY maternity, cardiac, cost, projects, and preventable-readmission releases, 2024 SPARCS discharges by diagnosis, primary payer, and published length of stay (including the 120+ group), Medicare inpatient/outpatient services and federal cost reports, CMS quality, current enrollment ownership and clinicians, ownership changes, and selected outpatient Medicaid rate add-ons. The price tables cover the three named Stony Brook hospital locations (University, Southampton, and Eastern Long Island). Each published MRF carries its own location, NPI list and file date. Choose a payer and plan to load one slice. Other hospitals' negotiated prices have not been collected. Medicaid spending is national published outpatient/professional HCPCS spending of billing NPIs on the matched NY enrollment list. Counting reported claim lines or paid amounts cannot identify distinct patients across services or assign them to an individual campus.

The builder uses the environment's preinstalled DuckDB and pdfplumber for the HHS Parquet and NY fee schedule, respectively. The dashboard itself requires no external services. Inspect the official source URLs in `config/hospital_peer_sources.json` and retrieval dates and checksums in `config/hospital_peer_pins.json`. Fetch is explicit. A changed source fails verification. Build the audited evidence registry first, then run:

```powershell
python -B -m census_explorer.hospital_peer_fetch artifacts/review/hospital-linkage/peer-inputs
python -B -m census_explorer.hospital_peers artifacts/review/hospital-linkage/peer-inputs artifacts/review/hospital-linkage/registry
python -B -m census_explorer.cli site build --base /census-explorer/ --data-dir data/census-release-pinned --hospitals artifacts/review/hospital-linkage/registry --out artifacts/review/census-explorer
python -B -m unittest discover -s tests -t .
node --test tests/js/hospital-peers.test.js
```

Each period file and its catalog have SHA-256 pins. The site builder verifies the enriched registry and the peer slices. The browser verifies the catalog and the selected slice before enabling sorting, restrictions, or CSV export. The source catalog distinguishes NY PFIs, filing certificates, Medicare CCNs, enrollment IDs, and billing NPIs.

The 2024 infection release uses hospital-specific tables and figures from the NYSDOH technical report. Appendix 4 supplies the reporting alias, PFI, and county. A PFI can have more than one reporting unit. Reviewed shortened Table 12 labels are checked against the appendix. Ambiguous or unlisted names retain their source values, lack a PFI and are excluded from peer medians. Graph-only intervals have no numeric value in the export. The 2007 pilot encrypted hospital identifiers. The 2008–2023 releases use the state open-data series. The PSI 90 composite is a separate comparison view with a published confidence interval and software version; NYSDOH's file skips 2016.

Peers can be defined by county and current HFIS ownership, or by choosing hospitals and setting the benchmark to the shortlist. The median uses one comparable numeric observation per identity. Diagnosis, length-of-stay and primary-payer totals reconcile for each facility and for the separate unassigned group in the 2024 discharge release.
