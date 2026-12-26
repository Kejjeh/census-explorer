# Hospital financial support ledger

Review checkpoint, December 2026. [Source inventory](ACQUISITION.md). Preserve the existing production release. Start with One Brooklyn, Jamaica, Flushing, Crouse, Wyckoff and Episcopal Health Services. Use the audited reporting entity and December fiscal year as the unit. Campus links provide navigation only.

1. Recheck pinned FAC packages and try the IRS bulk XML series independently of ProPublica. Publish only organizational extracts. Retain source URL, SHA-256, page or object ID, period and any exceptions.
2. Require operating revenue less expense to tie to the reported subtotal or explicitly reconcile additional items. Separate recognized dollars, cash, advances, debt service, capital spending, ceilings and unresolved settlements. Unknown stays blank.
3. Stress individual recognized lines once. Distinguish recurring reimbursement from time-limited assistance. Annual break-even at fixed expenses is a sensitivity. Withhold sustainable allocations without verified recurring flows, capital plans and repayment requirements.
4. Test identity, uniqueness, missingness, evidence scope and reproducibility offline. Record exceptions and manual checks before any public promotion.

## Review release

[Standalone interactive page](../../intelligence/ledger.html) · [Ledger CSV](evidence/support_ledger.csv) · [Source inventory](ACQUISITION.md) · [Settlement request draft](SETTLEMENT_REQUEST.md)

Download the HTML and open it locally. All rows are embedded. Source links require internet access. Building it here does not change the published site. It gets there only in a release the owner approves. [Browser checks](https://github.com/Kejjeh/census-explorer/actions/runs/49183973708) covered 120 combinations at each of 375 and 1360 pixels. [Offline suite](https://github.com/Kejjeh/census-explorer/actions/runs/49183981136) ran 595 tests, 17 skipped. The private working database hospital-ledger.duckdb retains the earlier voucher data and separate ledger tables. Independent DuckDB checks tied 24 operating and cash calculations and reproduced 125 seven-field IRS matches.

### Evidence model

* The [18 FAC files](evidence/audit_index.csv) for the six listing EINs were re-fetched and SHA-256 checked against [retrievals](evidence/retrievals.csv). [Statements](evidence/pilot_statements.csv) use the 2023 and 2025 reports and their prior-year columns. The 2024 Episcopal entries use its 2024 audit. The 2025 Episcopal statement and cash pages required OCR. Revenue less expense tied to the independently printed result and 2024 comparative figures agreed. Keep its OCR flag until visual recheck. Other statements use reviewed PDF text. Page numbers count from the first PDF page. Report codes retain the final five digits including leading zeroes of the FAC number before the host suffix. Unique within the selected set only.
* [Entities](evidence/pilot_entities.csv) link FAC listing EINs to current directory navigation. Compared all nine PFI sets, operating certificates and CCNs to the release records block pinned by intelligence/source.js. These are current associations. A listing EIN can point to a broader consolidated parent. No ownership history, separate campus financial results or cross-issuer sums inferred. Jamaica and Flushing issue separate statements under MediSys. Crouse Health Hospital Inc is the tax filer while the audited entity is Crouse Health System Inc and Affiliates.
* [Program details](evidence/pilot_programs.csv) record 103 observed amounts. The two value columns describe the first fiscal year and the next. Where classifying an amount needs judgment, the `basis` column says what the report states and what it does not. The page shows that text beside the amount. Precision describes the disclosure. Dollar conversions retain its rounding. Recognized program revenue is already included. Receipts are as described by the issuer. DPT financing inflows are gross advances. The recovery column includes cash repayments, offsets against remittances and other recoupments. DPT revisions are changes in estimates already captured in earnings. Advance amounts due and deferred MCO payments are ending balances. None is a final adjudicated settlement. Do not add classifications or subtract a receipt from earnings. VAPAP, VAP, 1115 waiver funding and NYHER remain separate. ICP is the indigent care pool.
* [Obligations](evidence/pilot_obligations.csv) give 11 selected FY2025 schedules. Each series sums to the stated total. No annual breakout is inferred for an unlisted year. Jamaica groups years after 2029. Lease schedules are gross, debt may incorporate finance leases, and pension obligations stay separate. Never sum across schedules without reconciliation. The first scheduled debt payments for Flushing and One Brooklyn differ from their balance sheet current portions by $1,000 each. Episcopal reports approximately $73M of additional construction costs through 2029 on p28. Financing and annual timing remain unknown. Past purchases do not establish future maintenance needs.
* Revenue, expense, result, operating cash (CFO), cash purchases and principal use the displayed statement unit multiplied by the unit column. The final ledger uses nominal USD throughout. Cash remainder equals CFO less purchases and principal paid. Jamaica and Flushing combine finance leases with debt. Wyckoff reports net purchases. Capital grants, new borrowing, other financing and restrictions matter. This remainder cannot establish unrestricted liquidity or a funding allocation.

### What the scenarios measure

For reported result R and a separately recognized amount A, removing fraction f produces R − f × A. The annual break-even gap is max(0, f × A − R). The CSV uses 100% withdrawal for each separate stress. It does not identify all extraordinary support. VAPAP is the primary targeted-grant stress. DPT is a separate test of recurring reimbursement exposure, subject to reauthorization. An unobserved amount suppresses that calculation. An explicit zero preserves the reported result. The median of three consecutive complete annual ex-VAPAP gaps is a backward-looking persistence indicator. Three groups meet that threshold for 2025:

| Annual gap without VAPAP | 2023 | 2024 | 2025 | Median |
|---|---:|---:|---:|---:|
| One Brooklyn | $355.25M | $187.91M | $140.00M | $187.91M |
| Jamaica | $87.85M | $85.91M | $103.99M | $87.85M |
| Episcopal | $93.51M | $26.74M | $87.04M | $87.04M |

One Brooklyn's median is sensitive to the 2024 loss. Jamaica recognized no VAPAP in 2024. All three keep other programs, including the 1115 waiver grants that Jamaica and Episcopal began to recognize in 2024. Jamaica's 2022 and 2023 statements consolidate a dormant housing company and its 2025 report does not. Its 2024 operating figures are the same in both presentations.

Annual accounting tests have high arithmetic confidence conditional on transcription and fixed assumptions. The narrative-based inputs have approximate precision. Receipts and deferred advances never qualify as substitutes. The sustainable requirement is withheld in every row. Release a range only after reconciling program-period to fiscal-year cash, recurring operations and expected volume, minimum capital needs net of grants, debt service, unrestricted liquidity, reserve policy and committed funding. Avoid counting interest already expensed or depreciation and replacement capex twice.

### Exceptions to carry forward

1. The six 2024 certificate operating results from intelligence/accounts.json differ from statement outcomes. Signed audit minus ICR differences range from −$51.30M at Crouse to +$6.60M at Episcopal. All dates align. Scope, intercompany eliminations, capitation and classification require line-level bridges. Crouse changes sign. No automatic substitution.
2. Crouse FY2025 p15 prints an extra digit in the DPT receipt. The amount stays unknown. Wyckoff p8 operating loss before other changes is $45.132M versus $34.293M after other changes. Wyckoff receipts stay outside recognition stresses. A FY2024 VAP versus VAPAP label conflict remains open.
3. Jamaica FY2022 cash flow shows $98.398M of advances versus $98.397M in the note. Cash statement controls. FY2024 patient revenue differs by $1,000 between note and statement. FY2025 Jamaica DPT payable decline exceeds disclosed recoupment by $1,000. Flushing's decline ties. One Brooklyn's FY2025 DPT receivable is $19.1M versus $19.2M across notes. No forced balancing entries.
4. Episcopal's supplemental funding is classed as recognized, although the note says "received". In every year the lines add up to an operating revenue line on the statement, $118.306M, $137.081M and $187.226M for 2023–25. The 2025 report's accounting policy recognizes this funding as services are provided and defers the rest, $28.2M at December 2025. The 2024 report has no such policy, so 2023 rests on the tie to the statement alone. Its 2023 split of VAP and VAPAP comes from the 2024 report and agrees with the state cost filing ($19,128,526 and $99,177,479).
5. Crouse's 2023 report describes rate add-ons without naming DPT, so 2022 ($58.3M) is classed by judgment. The 2024 report names DPT and repeats $68.7M for 2023.
6. Two amounts stay blank because the report prints one figure for several programs. Episcopal's 2022 VAPAP is inside $114.821M with the value-based payment quality program. Jamaica's 2022 VAP is inside $26.420M with the same program. Jamaica's state cost filing puts its 2023 VAPAP ($58,007,193) under VAP.
7. The Comptroller series omits external-system Medicaid provider payments and includes nonprogram spending. No dollar attribution from voucher name matching. Actual hospital-by-plan settlements remain outstanding.

### IRS verification and replay

[IRS bulk downloads](https://www.irs.gov/charities-non-profits/form-990-series-downloads) · [Archive hashes](evidence/irs_archives.csv) · [Selected XML fields](evidence/irs_originals.csv). The original 403 on direct links was overcome using official bulk archives. [Capture run](https://github.com/Kejjeh/census-explorer/actions/runs/49183254361) includes indexes 2023–26. [Additional checks](https://github.com/Kejjeh/census-explorer/actions/runs/49183427687) examined program terms and neighboring batches. Only structured fields and hashes persist here. Runner originals were temporary.

128 returns for 40 filer EINs including all pilots. 122 unique EIN-period combinations. Six repeated periods are retained by object ID without inferring amendment status. 125 returns agree with all seven fields in the previous extract. Two have no comparison. Auburn Community Hospital FY2024 object 202642369349301094 differs in five fields including $912,742 more revenue than 202513189349303141. Do not select a version without review. Three indexed objects remain unmatched (202541339349307119, 202641279349302824, 202621329349303887). These checks neither establish audit scope nor identify support receipts.

Rebuild offline with Python 3.11 or later. A fresh release needs manual review of changed pins, source pages and named amounts. Use an external cache for optional retrieval with Poppler, Tesseract, defusedxml 0.7.1 and unzip with Deflate64 support. A full refresh downloads multiple gigabytes. Save only the four IRS job outputs as separate UTF-8 NYFIN logs for optional --tax-logs input. Recheck all differences before promotion. The 2023 index lacks batch identifiers so the collector searches monthly archives. The support ledger itself rebuilds from the four curated pilot CSV files, audit index and pinned accounts.

```sh
python -B -m census_explorer.ledger
python -B -m unittest tests.test_ledger tests.test_acquire_support
python -B -m unittest discover -s tests -t .
# Optional retrieval
python -B -m census_explorer.ledger_sources ../fac-cache --fetch
for year in 2023 2024 2025 2026; do
  python -B -m census_explorer.ledger_sources ../irs-cache --fetch --irs "$year" > "../irs-$year.log"
done
python -B -m census_explorer.ledger --tax-logs ../irs-2023.log ../irs-2024.log ../irs-2025.log ../irs-2026.log
```

Leave main and Pages unchanged until approved for promotion. Roll back by reverting the ledger review changes on the review branch. No live data migration is required.
