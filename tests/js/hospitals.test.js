/* Hospital layer logic, on SYNTHETIC records (no real hospital). */
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const H = require('../../web/hospitals.js');

const site = (id, extra = {}) => ({
  fac_id: id, name: `Synthetic ${id}`, type: 'Hospital', type_group: 'hospital',
  county_fips: '36001', county_name: 'Albany', county_name_hfis: 'Albany',
  ownership: 'County', city: 'Testville', address1: '1 Test St',
  location_status: 'valid', lat: 42.6, lon: -73.7, map_status: 'mapped', ...extra,
});

test('organization links preserve exact HFIS names, both roles, and distinct parent-system routes', () => {
  const n = "A & B's Network";
  const a = site('01', {operators: [{name:n}], cooperators:[n,n]});
  const b = site('02', {cooperators:[n], type_group:'extension'});
  const c = site('03', {operators:[{name:n + ' Inc'}], parent_system:{system:n}});
  const rows = H.organizationSites([a,b,c], 'organization', n);
  assert.deepEqual(rows.map(x => [x.site.fac_id,x.roles]), [
    ['01',['Operator','Cooperator']], ['02',['Cooperator']],
  ]);
  assert.deepEqual(H.organizationSites([a,b,c], 'system', n).map(x => x.site.fac_id), ['03']);
  for (const kind of ['organization','system']) {
    assert.deepEqual(H.parseHospitalRoute(H.organizationRoute(kind, n + ' / East')), {kind, name:n + ' / East'});
  }
  assert.deepEqual(H.parseHospitalRoute('#hospitals/organization/%xx'), {site:null});
  assert.equal((H.orgLinks([n,n]).match(/<a /g) || []).length, 1);
  assert.match(H.orgLinks([]), /None listed/);
  assert.match(H.parentHtml(a), /No parent system confirmed/);
  const html = H.parentHtml({...c, parent_system:{system:n, title:'Hospital report',
    year:2024, basis:'Fiscal year', url:'https://example.org/report', via:'Regional Network'}});
  for (const v of ['Fiscal year 2024','https://example.org/report','Regional Network','#hospitals/system/']) assert.ok(html.includes(v));
});

const SITES = [
  site('0101'),
  site('202', { type: 'Hospital Extension Clinic', type_group: 'extension',
    location_status: 'missing', lat: null, lon: null, map_status: 'not_mapped_no_location' }),
  site('303', { county_fips: '36089', county_name: 'St. Lawrence', ownership: 'State' }),
  site('404', { county_fips: '36089', county_name: 'St. Lawrence', name: '=HYPERLINK("x")' }),
];

test('report links use exact certificate and included HFIS ID; NPI and MMIS searches preserve scope', () => {
  const evidence = { reports: { '0101000H': { ccn: '330013' } },
    sites_by_certificate: { '0101000H': ['01', '02'] } };
  const entities = new Map([['330013', { enrollments: [{ npi: '1111111111',
    additional: ['2222222222'], medicaid: [{id: '00000444'}] }] }]]);
  const sites = ['01', '02', '03', '04'].map((id) => site(id, {
    operating_certificate: '0101000H', type_group: id === '03' ? 'extension' : 'hospital',
  }));
  for (const q of ['330013', '1111111111', '2222222222', '00000444']) {
    assert.deepEqual(H.filterSites(sites, {q}, evidence, entities).map((s) => s.fac_id), ['01', '02']);
  }
  assert.equal(H.reportForSite(undefined, sites[0]), null);
  assert.equal(H.reportForSite(evidence, sites[2]), null);
});

test('quality tables retain unavailable values, suppression and the measure-specific period', () => {
  const row = { id: 'READM_30_HF', name: 'Heart failure', score: 'Not Available',
    start: '07/01/2023', end: '06/30/2025', denominator: 'Not Available', lower: 'Not Available',
    upper: 'Not Available', comparison: 'Not Available', note: '1: Too few cases' };
  const result = H.qualityHtml([row, {...row, id: 'MORT_30_STK', name: 'Stroke', score: '0', note: ''}]);
  for (const text of ['Not Available', 'Too few cases', '07/01/2023', '06/30/2025', 'Readmissions',
    'Mortality', '>0%</strong>']) assert.ok(result.includes(text));
  assert.ok(!result.includes('Not Available%'));
});

test('filters combine and never drop an unlocated site', () => {
  assert.deepStrictEqual(H.filterSites(SITES, { county: '36001' }).map((s) => s.fac_id), ['0101', '202']);
  assert.deepStrictEqual(H.filterSites(SITES, { type: 'group:extension' }).map((s) => s.fac_id), ['202']);
  assert.deepStrictEqual(H.filterSites(SITES, { owner: 'State' }).map((s) => s.fac_id), ['303']);
  assert.deepStrictEqual(H.filterSites(SITES, { q: '0101' }).map((s) => s.fac_id), ['0101']);
  assert.strictEqual(H.filterSites(SITES, {}).length, SITES.length);
});

test('map, table and CSV describe the same filtered records', () => {
  const filtered = H.filterSites(SITES, { county: '36001' });
  const plan = H.mapPlan(filtered, ['36001']);
  assert.deepStrictEqual(plan.drawn.map((s) => s.fac_id), ['0101']);
  assert.strictEqual(plan.unlocated, 1);
  const lines = H.sitesCsv(filtered, { retrieval_manifest_id: 'm', dates: { nys: 'd' } })
    .trim().split('\r\n');
  assert.strictEqual(lines.length, 1 + filtered.length);
  assert.strictEqual(lines[0], H.SITE_CSV_COLUMNS.join(','));
  assert.ok(lines[1].startsWith('0101,'), 'leading zero kept');
  assert.ok(lines[2].includes('missing'));
});

test('sites outside the mapped counties are counted, not drawn', () => {
  const plan = H.mapPlan(SITES, ['36001']);
  assert.strictEqual(plan.outside, 2);
  assert.strictEqual(H.mapPlan(SITES, null).drawn.length, 3);
});

test('CSV cells cannot run as spreadsheet formulas; negative numbers stay numbers', () => {
  assert.strictEqual(H.hospCsvField('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.strictEqual(H.hospCsvField('-73.75'), '-73.75');
  assert.strictEqual(H.hospCsvField('-x'), "'-x");
});

test('ratings: unavailable is a reason, never zero', () => {
  const r = H.ratingSummary({ overall_rating_status: 'not_available', overall_rating: null,
    overall_rating_footnotes: [{ code: '19', text: 'Shown only for IQR/OQR hospitals.' }] });
  assert.strictEqual(r.short, 'Not available');
  assert.deepStrictEqual(r.notes, ['Footnote 19: Shown only for IQR/OQR hospitals.']);
  const none = H.ratingSummary({ overall_rating_status: 'not_available', overall_rating_footnotes: [] });
  assert.deepStrictEqual(none.notes, ['CMS gives no footnote for this.']);
  assert.strictEqual(H.ratingSummary({ overall_rating_status: 'rated', overall_rating: 4,
    overall_rating_footnotes: [] }).short, '4 of 5');
});

test('links: only https on official hosts, CCN in the documented form', () => {
  const reg = { links: { care_compare_prefix: 'https://www.medicare.gov/care-compare/details/hospital/' } };
  assert.strictEqual(H.careCompareUrl(reg, '33009F'),
    'https://www.medicare.gov/care-compare/details/hospital/33009F');
  assert.strictEqual(H.careCompareUrl(reg, '33/../x'), null);
  assert.strictEqual(H.safeOfficialUrl('javascript:alert(1)'), null);
  assert.strictEqual(H.safeOfficialUrl('http://data.cms.gov/x'), null);
  assert.strictEqual(H.safeOfficialUrl('https://evil.example/x'), null);
});

test('escaping covers markup and quotes', () => {
  assert.strictEqual(H.hEsc(`<img src=x onerror="a">'`), '&lt;img src=x onerror=&quot;a&quot;&gt;&#39;');
});

test('facets list unmatched counties rather than hiding them', () => {
  const f = H.facets([...SITES, site('9', { county_fips: null, county_name_hfis: 'Nowhere', county_name: 'Nowhere' })]);
  assert.ok(f.counties.some((c) => c.value === 'unmatched' && c.label === 'Nowhere (no FIPS)'));
});

test('the CSV keeps every bed record whole, one row per site, never a total', () => {
  const beds = [
    { category: 'Intensive Care', beds: 10, measure_value_raw: '10', count_note: '', sub_type: 'Permanent',
      effective_date_raw: '03/21/1988', effective_date: '1988-03-21', effective_date_note: '' },
    { category: 'Intensive Care', beds: 4, measure_value_raw: '4', count_note: '', sub_type: 'Temporary',
      effective_date_raw: '05/01/2020', effective_date: '2020-05-01', effective_date_note: '' },
    { category: 'Pediatric', beds: null, measure_value_raw: '', count_note: 'no count published', sub_type: 'Permanent',
      effective_date_raw: '13/45/2020', effective_date: null, effective_date_note: 'unparseable' },
    { category: 'Medical / Surgical', beds: 120, measure_value_raw: '120', count_note: '', sub_type: 'Permanent',
      effective_date_raw: '12/30/2008', effective_date: '2008-12-30', effective_date_note: 'conversion_default' },
  ];
  const reg = { retrieval_manifest_id: 'm', data_mode: 'fixture', rules_version: 1, rules_sha256: 'abc', dates: { nys: 'd' } };
  const text = H.sitesCsv([site('0101', { certified_beds: beds }), site('9')], reg);
  const lines = text.trim().split('\r\n');
  assert.strictEqual(lines.length, 3, 'one row per site');
  // Parse the quoted CSV cell back out.
  const cells = [];
  let cur = ''; let q = false;
  for (let i = 0; i < lines[1].length; i += 1) {
    const ch = lines[1][i];
    if (q) { if (ch === '"' && lines[1][i + 1] === '"') { cur += '"'; i += 1; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { cells.push(cur); cur = ''; } else cur += ch;
  }
  cells.push(cur);
  const col = (name) => cells[H.SITE_CSV_COLUMNS.indexOf(name)];
  assert.deepStrictEqual(JSON.parse(col('certified_bed_records_json')), beds);
  assert.strictEqual(col('data_mode'), 'fixture');
  assert.strictEqual(col('rules_sha256'), 'abc');
  assert.ok(!H.SITE_CSV_COLUMNS.some((c) => /total|capacity|sum/i.test(c)));
});

test('registry and certification must come from the same build', () => {
  const reg = { schema_version: 3, data_mode: 'live', retrieval_manifest_id: 'a', rules_sha256: 'r' };
  assert.doesNotThrow(() => H.checkPair(reg, { ...reg }));
  assert.throws(() => H.checkPair(reg, { ...reg, retrieval_manifest_id: 'b' }), /does not belong/);
  assert.throws(() => H.checkPair(reg, { ...reg, rules_sha256: 'x' }), /does not belong/);
  assert.throws(() => H.checkPair(reg, { ...reg, data_mode: 'fixture' }), /does not belong/);
  assert.throws(() => H.checkPair({ ...reg, data_mode: 'demo' }, null), /unknown data mode/);
});

test('non-live hospital data always carries its own warning', () => {
  assert.strictEqual(H.modeWarning({ data_mode: 'live' }), '');
  assert.match(H.modeWarning({ data_mode: 'fixture' }), /SYNTHETIC HOSPITAL DATA/);
});

test('a point outside its listed county is listed, exported and counted, never drawn', () => {
  // The reviewed real pattern (HFIS 15716): listed Albany, point in Queens.
  const van = site('15716', {
    name: 'Synthetic mobile van', type: 'Mobile Hospital Extension Clinic', type_group: 'extension',
    address1: '327 Beach 19th Street', city: 'Far Rockaway', zip: '11691',
    lat: 40.59866, lon: -73.753, location_county_check: 'in_other_county',
    location_in_county_fips: '36081', location_in_county_name: 'Queens',
    map_status: 'not_mapped_county_conflict',
    map_reason: 'Not drawn. HFIS lists this site in Albany County, but its published point lies in Queens County.',
  });
  const sites = [...SITES, van];
  const albany = H.filterSites(sites, { county: '36001' });
  assert.ok(albany.some((s) => s.fac_id === '15716'), 'the county filter keeps the listed county');
  for (const scope of [['36001'], ['36081'], null]) {
    const plan = H.mapPlan(albany, scope);
    assert.ok(!plan.drawn.some((s) => s.fac_id === '15716'), `never drawn (scope ${scope})`);
    assert.strictEqual(plan.conflict, 1);
    assert.strictEqual(plan.drawn.length + plan.unlocated + plan.conflict + plan.outside, albany.length);
  }
  // Nor under the county its point lies in: the filter there does not include it.
  assert.ok(!H.filterSites(sites, { county: '36081' }).some((s) => s.fac_id === '15716'));
  assert.strictEqual(H.mapLabel(van), 'Not mapped: published point is in Queens County, not the listed Albany');
  assert.strictEqual(H.mapLabel(sites[0]), 'Mapped');
  assert.match(H.planSentence(H.mapPlan(albany, ['36001'])),
    /1 is not drawn because the published point lies outside the listed county.*NYSDOH geocodes of each site's mailing address/);
  const lines = H.sitesCsv(albany, { retrieval_manifest_id: 'm', data_mode: 'live', dates: { nys: 'd' } }).trim().split('\r\n');
  assert.strictEqual(lines.length, 1 + albany.length);
  const header = lines[0].split(',');
  const row = lines.find((l) => l.startsWith('15716,'));
  assert.ok(row.includes(',40.59866,-73.753,valid,'), 'published coordinates exported as published');
  assert.ok(row.includes(',36081,Queens,not_mapped_county_conflict,'), 'point county and map status exported');
  assert.ok(header.includes('map_status') && header.includes('map_reason') && header.includes('hfis_county_name'));
});

test('an extension site at a CCN address is never labelled a candidate', () => {
  assert.strictEqual(H.candidateText({ ccn: '330395', state: 'candidate', role: 'same_address_extension_site' }),
    'same address only; not a candidate');
  assert.strictEqual(H.candidateText({ ccn: '330395', state: 'candidate', role: 'hospital_candidate' }),
    'Candidate (unreviewed)');
  const csv = H.sitesCsv([site('15716', { cms_candidates: [{ ccn: '330395', state: 'candidate', role: 'same_address_extension_site' }] })],
    { retrieval_manifest_id: 'm', data_mode: 'live', dates: { nys: 'd' } });
  assert.ok(csv.includes('330395 (same address only; not a candidate)'));
});

/* ------------------------------------------- milestone 1: HFIS directory */

// A main hospital with one division and three extension sites, shaped like
// HFIS 1 and its linked sites but entirely synthetic.
const DIR = [
  site('1', { site_role: 'hospital', linked_divisions: ['2'], linked_extensions: ['30', '31', '32'] }),
  site('2', { site_role: 'hospital_division', main_site_fac_id: '1', main_site_status: 'listed', name: 'Synthetic South Campus' }),
  site('30', { type: 'Hospital Extension Clinic', type_group: 'extension', site_role: 'extension', main_site_fac_id: '1', main_site_status: 'listed' }),
  site('31', { type: 'School Based Hospital Extension Clinic', type_group: 'extension', site_role: 'extension', main_site_fac_id: '1', main_site_status: 'listed' }),
  site('32', { type: 'Hospital Extension Clinic', type_group: 'extension', site_role: 'extension', main_site_fac_id: '1', main_site_status: 'listed',
    location_status: 'missing', lat: null, lon: null, map_status: 'not_mapped_no_location' }),
  site('40', { site_role: 'hospital', county_fips: '36089', county_name: 'St. Lawrence' }),
];

test('the directory opens on hospitals; extension sites join only when included', () => {
  const hosp = H.filterSites(DIR, { hospitalsOnly: true });
  assert.deepStrictEqual(hosp.map((s) => s.fac_id).sort(), ['1', '2', '40']);
  assert.ok(hosp.every((s) => s.type_group === 'hospital'), 'divisions are hospitals and stay in');
  assert.strictEqual(H.filterSites(DIR, { hospitalsOnly: false }).length, DIR.length);
  // Map, table and CSV all follow the same filtered list.
  const plan = H.mapPlan(hosp, null);
  assert.deepStrictEqual(plan.drawn.map((s) => s.fac_id).sort(), ['1', '2', '40']);
  const csv = H.sitesCsv(hosp, { retrieval_manifest_id: 'm', data_mode: 'live', dates: { nys: 'd' } }).trim().split('\r\n');
  assert.strictEqual(csv.length, 1 + 3);
  assert.ok(!csv.some((l) => /^3[0-2],/.test(l)), 'no extension row in the hospitals-only CSV');
});

test('role and county filters combine with the extension switch', () => {
  assert.deepStrictEqual(H.filterSites(DIR, { hospitalsOnly: true, role: 'hospital_division' }).map((s) => s.fac_id), ['2']);
  assert.deepStrictEqual(H.filterSites(DIR, { role: 'extension' }).map((s) => s.fac_id).sort(), ['30', '31', '32']);
  assert.deepStrictEqual(H.filterSites(DIR, { hospitalsOnly: true, county: '36089' }).map((s) => s.fac_id), ['40']);
  assert.strictEqual(H.siteRole({ type_group: 'extension' }), 'extension');
});

test('every count says which set it covers', () => {
  const hosp = H.filterSites(DIR, { hospitalsOnly: true });
  assert.strictEqual(H.directorySentence(hosp, DIR, { hospitalsOnly: true }),
    '3 of 3 hospitals match (main hospitals and hospital divisions). 3 extension sites are not shown; include them to see all 6 sites.');
  assert.strictEqual(H.directorySentence(DIR, DIR, { hospitalsOnly: false }),
    '6 of 6 sites match, extension sites included (3 hospitals and 3 extension sites in all).');
});

test('a profile lists every linked site, divisions and extensions apart', () => {
  const byId = new Map(DIR.map((s) => [s.fac_id, s]));
  const linked = H.linkedSites(byId, byId.get('1'));
  assert.deepStrictEqual(linked.divisions.map((s) => s.fac_id), ['2']);
  assert.deepStrictEqual(linked.extensions.map((s) => s.fac_id), ['30', '31', '32']);
  assert.strictEqual(linked.missing, 0);
  // Each child links back to the main site.
  [...linked.divisions, ...linked.extensions].forEach((c) => assert.strictEqual(c.main_site_fac_id, '1'));
  // A link to an ID the registry lacks is counted, never silently dropped.
  assert.strictEqual(H.linkedSites(byId, { linked_extensions: ['30', '999'] }).missing, 1);
  const csv = H.sitesCsv([byId.get('1')], { retrieval_manifest_id: 'm', data_mode: 'live', dates: { nys: 'd' } }).trim().split('\r\n');
  const header = csv[0].split(',');
  const cells = csv[1].split(',');
  assert.strictEqual(cells[header.indexOf('site_role')], 'hospital');
  assert.strictEqual(cells[header.indexOf('linked_division_fac_ids')], '2');
  assert.strictEqual(cells[header.indexOf('linked_extension_fac_ids')], '30; 31; 32');
});

test('hospital addresses never collide with census share links', () => {
  assert.deepStrictEqual(H.parseHospitalRoute('#hospitals/cms/330013'), { ccn: '330013' });
  assert.deepStrictEqual(H.parseHospitalRoute('#hospitals'), { site: null });
  assert.deepStrictEqual(H.parseHospitalRoute('#hospitals/site/1'), { site: '1' });
  assert.deepStrictEqual(H.parseHospitalRoute('#hospitals/site/0101'), { site: '0101' });
  assert.deepStrictEqual(H.parseHospitalRoute('#hospitals/site/<x>'), { site: null });
  assert.strictEqual(H.parseHospitalRoute('#view=%7B%7D'), null);
  assert.strictEqual(H.parseHospitalRoute('#hospitalsx'), null);
  assert.strictEqual(H.parseHospitalRoute(''), null);
  assert.strictEqual(H.hospitalRoute('15716'), '#hospitals/site/15716');
  assert.strictEqual(H.hospitalRoute(null), '#hospitals');
  assert.strictEqual(H.ROLE_LABEL.hospital_division, 'Hospital division');
});


test('annual profiles mark observed adjacent changes and keep missing and disputed filings separate', () => {
  const row = (year, ccn, certificate = '0123000H', issues = []) => ({
    year, ccn, certificate, issues, names: ['Former name'], file: year + '_0123000_ICR_Audited.csv',
  });
  const history = { sources: Object.fromEntries(['2010', '2011', '2012', '2013', '2014'].map(y => [y, {}])),
    records: [row('2010', '000001'), row('2011', '000002'), row('2013', '000003'),
      row('2014', '000004', '0123999H', ['Cover mismatch'])] };
  const html = H.icrTimeline(history, 'certificate', '0123000H');
  assert.match(html, /3 of 5 years verified/);
  assert.equal(html.split('differ from the preceding year').length - 1, 1);
  assert.match(html, /No verified filing/);
  assert.match(html, /Needs review/);
  assert.match(H.icrTimeline(history, 'ccn', '000004'), /0 of 5 years verified/);
  assert.equal(H.icrMatches(history.records[0], '2011', 'former'), false);
  assert.equal(H.icrMatches(history.records[0], '', 'FORMER'), true);
  assert.equal(H.icrMatches(history.records[3], '2014', '0123000H'), true);
  assert.equal(H.icrTimeline(null, 'ccn', '000001'), '');
});
