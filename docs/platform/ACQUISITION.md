# Supplemental payment evidence intake

[Subsequent XML verification and support ledger](LEDGER.md) supersedes the original direct XML access limitation for matched filings.

Plan recorded 2026-12-13 before the acquisition run. Preserve the [current application](HANDOFF.md) without changing estimates. Work only with public organizational records, on the existing review branch.

1. Collect legal-entity audits, IRS Form 990 filings, selected municipal bond disclosures, New York Comptroller payments, NYSDOH schedules and CMS directed payment decisions. Start with the 23 named recipients in [the comparison](SUPPORT_RESULTS.md), the existing case studies and relevant parents. Verify each entity separately.
2. Keep raw files in a private cache outside the repository. Use explicit retrieval, no credentials, no patient data, no paid services. Record source URL, retrieval date, size, SHA-256, reporting period, units, identifiers and missing coverage. The runner cache is temporary. Keep reproducible derived public organization-level evidence and source manifests.
3. Retain separate series for recognition, cash movements, awards, ceilings, obligations and contract terms. Treat related hospitals, parents and authorities as different entities. Require crosswalk, fiscal period and overlap review before any support calculation.
4. Run offline checks, compare source identifiers, reject malformed responses and revisit failures. Record actual coverage, remaining gaps and replay instructions here. No automatic production promotion.

## Acquisition checkpoint, December 13, 2026

[Public evidence tables](evidence/) are a review dataset. No site estimates changed. Missing records remain unknown. Do not add figures across tables.

| Evidence | Coverage and limitations |
|---|---|
| [Audit index](evidence/audit_index.csv) | 51 Federal Audit Clearinghouse packages linked from 21 EINs, plus NYC Health + Hospitals and WMC reports and an ECMC board book. The listing for 113418133 failed. PDF page hits are search leads (up to 20 per topic). Cover tokens do not establish reporting periods. No assurance of hospital-level scope. |
| [Tax returns](evidence/irs990.csv) | ProPublica Nonprofit Explorer IRS extracts for 40 of 42 selected EINs, 240 distinct periods ending June 2019 through December 2024. USD. Both assets less liabilities and revenue less expenses checked. No eligible rows for 453049405 or 141338307. All 41 original XML requests returned 403. No original return validation. Revenue less expenses includes nonoperating activity. Join to retrievals using ein followed by the nine digits. |
| [OSC](evidence/state_payments.csv) | [Five archive controls](evidence/state_archives.json), April 2021 through March 2026. FY2020–21 export timed out. 23,254,539 records screened for 26 candidate vendor IDs. 74,203 matching rows including 17 negative and 74 zero, 128 vendor-years. Signed USD cents. Department of Health is a subset of all purposes and the grants field is a subset of that department. Includes authorities, ambiguous entities and records vendors. Do not attribute to facilities. |
| [NYSDOH](evidence/ny_mmc_addons.csv) | 18 Medicaid managed care inpatient schedule versions, 422 positive safety-net or distress add-on cells across 13 versions. One-based source coordinates. Read titles and headers for effective dates and applicable units. Revisions, service types and shared provider codes repeat. These are unit prices. No comprehensive final settlement ledger. The federal DSH extract had no NY rows and was excluded. |
| [CMS](evidence/cms_decisions.csv) | 36 NY directed payment PDFs including nonhospital programs. 31 single or combined ceilings transcribed in USD. Blank means no single amount recorded. See notes for split periods, revisions and the September 2026 date conflict. Never sum amendments with originals. |
| [Reviewed PDFs](evidence/reviewed_pdf.csv) and [extracts](evidence/statement_extracts.csv) | Manual transcription in USD, with PDF page numbers. One consolidated audit and three EMMA disclosures. NewYork-Presbyterian FY2021–24 and Brookdale FY2011–12. Brookdale noncurrent amount unreadable. A fourth EMMA document could not be retrieved. Debt balances are not annual debt service. |

### Reconciliation notes

An independent DuckDB 1.5.2 read of the five tab-delimited archive bodies verified source counts and every selected vendor-year row count and net cent total. The source line plus fiscal year identifies each row. Retain 36 excess identical rows across the eight exported fields pending voucher review. [Open Book](https://wwe2.osc.state.ny.us/transparency/checkbook/chkbkMain.cfm) omits external-system Medicaid provider payments. Even the 13,384 DOH Local Grants And Public Assist rows lack sufficient program identification. A missing vendor-year is not proof of zero support.

One Brooklyn Health System FY2025 and FY2024 consolidated audit, figures in millions. Page 7 operating results of 45.997 and −187.912 already include grants of 384.539 and 192.270. Page 14 VAPAP received and recognized was 186 and zero. VAP and NYHER recognition are separate. Pages 19–20 report approximately 154.6 and 118.9 of directed payments in patient revenue. Do not add those amounts again or allocate them to Brookdale. FY2025 DPT receivable differs between pages 19 and 21 (19.1 versus 19.2). Resolve before converting to cash. Trace advances, offsets and repayments separately. Confirm entity boundaries, recognition period, overlap, recurrence and capital needs before estimating sustainable support.

### Replay

[Audit and tax capture](https://github.com/Kejjeh/census-explorer/actions/runs/49177156213) and [rate capture](https://github.com/Kejjeh/census-explorer/actions/runs/49176782284) ran in temporary runners. [Retrievals](evidence/retrievals.csv) records hashes and URLs. Remote originals expire with the runner. Retained private inputs include five OSC archives, all 36 CMS PDFs, three EMMA PDFs, the One Brooklyn audit, April 2026 managed care and fee-for-service workbooks and structured capture logs. No raw archives or voucher detail in Git.

Use Python 3.11+, DuckDB 1.5.2 for the optional database. For a fresh fetch use the Public hospital source review workflow or run the following in an environment with Poppler, openpyxl 3.1.5 and defusedxml 0.7.1. Retain standard output separately. Use the captured NYFIN JSON arrays for snapshot replay. New captures require review of changed sources.

```
python -B -m census_explorer.acquire_support ../audit-cache --fetch > ../statements.log
python -B -m census_explorer.support_rates ../rates-cache --fetch > ../rates.log
```

Place official OSC fiscal-year ZIPs and the CMS and reviewed PDFs in an external cache using the filenames in the controls (reviewed PDF key plus .pdf). The CMS index and manual extracts are frozen inputs checked against PDF hashes. Use new output paths. Identifiers and public table fields load as text to preserve leading zeros. Voucher cents and line numbers load as integers.

```
python -B -m census_explorer.osc_payments ../cache ../payments 2021 2025
python -B -m census_explorer.support_inventory ../cache ../payments ../statements.log ../rates.log ../summary --database ../hospital-finance.duckdb
python -B -m unittest tests.test_acquire_support
```
