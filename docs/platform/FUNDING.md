# Phase 11 · Public funding

Open `intelligence/#funding?site=1176`. The NY ledger follows a reporting certificate through audited 2010–2024 Institutional Cost Reports (ICRs). All figures are nominal US dollars. Current directory sites can share a certificate or Medicare provider. Historical identity may change. Never sum repeated site displays.

## Accounting positions

| Source | Meaning | Handling |
| --- | --- | --- |
| Exhibit 46, class 36 | 230 indigent care pool (ICP), 357 professional education, 356 OMH/OASAS disproportionate share, 361 intergovernmental transfer, 362 public indigent care adjustment, 231 and 358 assessments or contributions | Reverse the signed deduction for each revenue effect. Preserve negative adjustments. These amounts are already in Exhibit 46 net patient revenue. |
| Exhibit 46, 36/370 | HMO/PHSP Medicaid state-directed payment | Field available in dictionaries from 2023. No separate disclosure in the linked population. Do not infer directed payments from Medicaid rates, net Medicaid revenue, VBP QIP or payer residuals. |
| Exhibit 50, 4930/51 | ICP reimbursement reported on the financial aid exhibit | Show alongside 36/230 and compare signed distribution less receipt. Timing and basis require source review. Never substitute one for the other or add them. |
| Exhibit 27, class 37 | Government grants subtotal 90, DSRIP 187, interim access 190, VAP 193, VAPAP 196, VBP QIP 199, non-VAP critical access 208, quality/sole community lump sum 211, worker bonus 214 | Separate program disclosures and a subtotal which may overlap. The subtotal flows to Exhibit 26A. Do not add each detail again. Do not assume the selected lines form a complete decomposition. |
| [CMS FY 2024 cost reports](https://data.cms.gov/data-api/v1/dataset/44060663-47d8-4ced-a115-b53b4c270acb/data-viewer) | Disproportionate share adjustment, indirect medical education, net Medicaid revenue | Separate provider scope, actual dates and report number from the existing published report table. Require a unique report by CCN. Never sum with NY amounts. |
| NY Governor announcements | Selected project awards and preliminary partnership ceilings | Named site or project only. No apportionment to campuses, no cash receipt inference, no inclusion in operating revenue or stress tests. |

Annual report archives and dictionaries have source URLs, byte lengths, cache dates and SHA-256 in [report pins](../../config/ny_icr_payers.json) and [dictionary pins](../../config/ny_icr_dictionary.json). [2024 DOH instructions](https://healthweb-back.health.ny.gov/facilities/hospital/rate_setting/instructions/docs/2025-05-27_2024_icr.pdf) pp. 31–34 establish the grant carryover and retirement of IAAF from 2016 despite dictionary carryover. [State VAPAP guidance](https://healthweb-back.health.ny.gov/facilities/hospital/vapap/) describes the program change. The filing dictionary uses “Assistance” where DOH's program page uses “Assurance”. Program fields begin with the applicable annual dictionary, including DSRIP, IAAF and VAP in 2014, VAPAP and VBP QIP in 2016, lines 208 and 211 in 2017 and 214 in 2022.

The thirteen project links in [funding.js](../../intelligence/funding.js) were manually checked on December 13, 2026 against the [February 2023 emergency awards](https://www.governor.ny.gov/news/governor-hochul-announces-200-million-expand-emergency-departments-queens-and-rochester), [January 2025 Queens](https://www.governor.ny.gov/news/governor-hochul-unveils-transformative-investments-seven-hospitals-and-health-care) and [Bronx](https://www.governor.ny.gov/news/making-investments-bronx-governor-hochul-announces-support-new-safety-net-hospital-partnership) preliminary approvals and [April 2026 psychiatric awards](https://www.governor.ny.gov/news/governor-hochul-announces-137-million-awarded-expand-and-improve-inpatient-psychiatric-units). Only directly named facilities or partners were mapped. These selected announcements cannot measure statewide funding or yearly realized capital support. Refresh by confirming named recipient, project scope, date, amount and approval status against the issuer.

## Validation and calculation

The offline build verifies archive hashes, dictionary labels and numeric types, file identities, unique certificate stems, unique source cells and the following exact dollar identities. Absent components count as zero only inside sparse subtotal reconciliation. Unreported values remain unavailable in the ledger.

- Exhibit 46 field 249 equals 366 plus 230, 231, 356 through 364 and 370. Field 290 equals 249 + 289 + 395. Net 300 equals gross 200 less 290.
- Each active Exhibit 27 program total equals the preceding inpatient and outpatient fields combined. A stale cell address alone is insufficient.
- Gross or net disagreement with the warehouse service statement flags a scope mismatch. Both the display and the linked scenario preserve that exclusion. Differences in ICP exhibits are shown separately.
- The hypothetical loss applies only to positive 36/230 and 36/357 distributions independently present for the selected year and both prior years without scope flags. A selected 0–100% reduction multiplies their sum. The loss reduces net revenue and service result once. Expense stays fixed. New margin equals new service result divided by new net revenue. Withhold for inconsistent base identity, nonpositive remaining revenue or no qualifying pools. Repetition cannot establish future entitlement.

The compact JSON contains release ID, version and certificate-keyed histories. Each annual row is `[year, ICP effect, education effect, ICP receipt, details]`. Details use the remaining class 36 and 37 numeric line addresses in the table above plus optional `scope: true`. Values reflect respective accounting signs. A missing key or null means unavailable. No patient records or raw source extracts are included.

## Audited release

| Year | Filings | Linked | Outside cohort | ICP | Education | Unequal ICP amounts | Scope flags |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2010 | 191 | 124 | 67 | 122 | 39 | 65 | 4 |
| 2011 | 199 | 124 | 75 | 121 | 60 | 77 | 1 |
| 2012 | 196 | 124 | 72 | 122 | 59 | 71 | 3 |
| 2013 | 193 | 124 | 69 | 119 | 69 | 70 | 0 |
| 2014 | 191 | 126 | 65 | 122 | 71 | 69 | 1 |
| 2015 | 188 | 126 | 62 | 121 | 78 | 69 | 0 |
| 2016 | 183 | 126 | 57 | 124 | 78 | 68 | 1 |
| 2017 | 183 | 126 | 57 | 125 | 77 | 69 | 1 |
| 2018 | 181 | 126 | 55 | 125 | 83 | 66 | 3 |
| 2019 | 177 | 126 | 51 | 124 | 82 | 73 | 2 |
| 2020 | 174 | 126 | 48 | 124 | 87 | 75 | 1 |
| 2021 | 169 | 126 | 43 | 123 | 90 | 78 | 0 |
| 2022 | 166 | 126 | 40 | 124 | 91 | 79 | 1 |
| 2023 | 166 | 126 | 40 | 124 | 96 | 80 | 3 |
| 2024 | 165 | 127 | 38 | 123 | 97 | 79 | 5 |

The 1,883 linked filings represent today's directory cohort. In 2024, 41 comparable ICP pairs agreed, 79 differed and seven lacked one or both amounts. 92 filings disclosed a grant subtotal, 18 VAP and eight VAPAP. Repeated-pool scenarios were available for 112 of 127. A separate CSV extraction checked all 1,883 histories against the source archives. Two builds reproduced the same 114,891 bytes and SHA-256 `b608a0b4501437931fa583136bb746f98bfd48c5543d78a23c6994ec790c5f8f`.

## Replay

Use the current verified Atlas warehouse and the 30 pinned archives in an external cache. The commands run from the repository root with DuckDB and Node available. The first command emits annual coverage and the output digest. Compare the staged summary byte-for-byte before replacing production data. Revert the release as one unit if any linkage or digest check fails.

```sh
python -B -m census_explorer.funding /path/to/atlas.duckdb /path/to/icr-annual /path/to/stage/funding.json
python -B -m unittest discover -s tests -p test_funding.py
node tests/verify_funding.cjs
```

## Medicaid managed-care add-ons · historical rate review

The [Funding view](https://kejjeh.github.io/census-explorer/intelligence/#funding?site=1176) separates the published payment schedule from a hospital's reported income. The [reviewed schedule](../../intelligence/directed.json) includes the source labels, arrays, service periods, URLs and four file hashes. The five 2024 units are qualifying visits for clinic, ambulatory surgery and emergency services, acute DRG discharges and psychiatric exempt days. The three 2025 units are outpatient only. Dollar add-ons exclude underlying payment. An annual total requires eligible encounters by billing provider, effective period, product and service plus plan reconciliation. It cannot be inferred from all-payer SPARCS or reported Medicaid net revenue. Nothing here is added to the financial ledger.

| Source and period | Reviewed scope | Eligibility |
|---|---|---|
| [2024–25 safety-net outpatient](https://healthweb-back.health.ny.gov/health_care/medicaid/rates/updates/2024/medicaid_hmo_safety_net_rate_add-ons_apr2024-mar2025.htm) | 73 billing rows collapse to 19 agreeing certificate schedules | [Outpatient letter](https://www.health.ny.gov/health_care/medicaid/rates/updates/2024/docs/2024-09-20_hp_ltr.pdf) applies 1 April 2024 through 31 March 2025. Article 28 excludes designated clinic categories. |
| [October–December 2024 inpatient publication](https://healthweb-back.health.ny.gov/facilities/hospital/reimbursement/apr-drg/rates/ffs/2024/10-01/pub_ip_mmc_oct2024.pdf) | Same 19 certificates. Use acute column 12 and the exempt psychiatry safety-net column separately. Never take the neighboring H+H column. | [Billing guidance](https://www.health.ny.gov/facilities/hospital/reimbursement/apr-drg/letters/2024/docs/2024-09-20_health_plan_letter-apr.pdf). Some psychiatry cases qualify under discharge rules instead. Zero per-day entries are unavailable in the calculator. |
| [2025–26 safety-net outpatient](https://healthweb-back.health.ny.gov/health_care/medicaid/rates/updates/2025/2025-10-16_safety_net_ltr.htm) | 19 named schedules, same certificate set | 1 April 2025 through 31 March 2026. Preserve service categories and the year-specific rate. |
| [2025–26 H+H ACR](https://healthweb-back.health.ny.gov/health_care/medicaid/rates/updates/2026/acr_nyc_hh_add-ons.htm) | 11 billing rows, 10 named facilities. Two Queens rows agree. | Named PFI and certificate both required. Ten MMIS and NPI pairs matched the reviewed extract, the additional Queens pair remains unconfirmed. No doubling of the Queens result. |

Keep seven-digit codes as strings and require the H suffix on the Atlas reporting certificate. Eighteen of the 19 safety-net codes occur in the directory across 32 site pages. The amount remains a named schedule on all those pages. Do not allocate a shared amount to a campus. The Oishei schedule uses 1401002 while the directory records a different certificate, so no site link is made. ACR has ten named PFIs in a separate cohort. North Central Bronx cannot inherit Jacobi’s add-ons by sharing a certificate.

For SBH a hypothetical ten qualifying ED visits at the 2025–26 rate of $444 produce $4,440 before contract and reconciliation differences. Ten qualifying 2024–25 clinic visits produce $3,370. A rate calculation uses exactly one selected service and whole nonnegative count. It excludes missing or unverified periods and never fills in actual volume.

### Reproduce the directed schedule check

Run `python -B -m census_explorer.directed_rates "$RATE_CACHE"` with the four cached basenames and Poppler's pdftotext on PATH. Add `--fetch` only for explicit public retrieval into an empty directory. The first www-host retrieval returned HTTP 403 for all four URLs. The official NY DOH public provider pages and rate snapshot were available under healthweb-back.health.ny.gov. Their checksums and every reported unit were checked on the [second verification run](https://github.com/Kejjeh/census-explorer/actions/runs/49166168845). The original reviewed hospital schedule was independently read from the letters, the MMIS table and the two inpatient schedules. The offline verifier compares a new extraction with that reviewed transcription and fails on any changed input hash, provider count or reviewed amount. Preserve each historical source separately. Review any rate revision manually before updating a pin.
