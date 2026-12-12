// Browser acceptance for milestone 1: the HFIS hospital directory.
//
//   node tests/acceptance/directory.mjs \
//     --local  http://127.0.0.1:8765/ \
//     --static http://127.0.0.1:8899/census-explorer/ \
//     [--site 1 --extensions 14 --divisions 1] [--out artifacts/acceptance/directory-<stamp>]
//
// Defaults name the reviewed journey: Albany Medical Center Hospital, HFIS
// site 1, with 14 extension sites and 1 hospital division. A live build is
// required. --rehearsal accepts a fixture build so the script itself can be
// exercised offline; its report is titled SYNTHETIC REHEARSAL and is never
// acceptance evidence.
//
// Writes report.md, report.json and screenshots; exits non-zero on any failure.

import fs from 'node:fs';
import path from 'node:path';
import { loadPlaywright, parseArgs, outDir, createReport, requireLiveTargets } from './lib.mjs';

const args = parseArgs(process.argv.slice(2), {
  local: '', static: '', out: '', site: '1', extensions: '14', divisions: '1', rehearsal: false, 'preflight-only': false,
});
if (!args.local && !args.static) { console.error('give --local and/or --static'); process.exit(2); }
const targets = [['local', args.local], ['static', args.static]].filter(([, u]) => u);
if (!args.rehearsal) await requireLiveTargets(targets);
else console.log('SYNTHETIC REHEARSAL: fixture targets accepted; nothing here is acceptance evidence.');
if (args['preflight-only']) process.exit(0);
const { chromium } = await loadPlaywright();
const dir = outDir(args.out, args.rehearsal ? 'directory-REHEARSAL' : 'directory');
const report = createReport(dir, args.rehearsal
  ? 'HFIS directory journey: SYNTHETIC REHEARSAL (fixture data, not acceptance)'
  : 'HFIS directory browser acceptance (live data)');
const MAIN = args.site;
const WANT_EXT = Number(args.extensions);
const WANT_DIV = Number(args.divisions);
const DESKTOP = { width: 1480, height: 1000 };
const NARROW = { width: 390, height: 844 };
const browser = await chromium.launch();

const text = async (page, sel) => ((await page.textContent(sel)) || '').replace(/\s+/g, ' ').trim();
const marks = (page) => page.$$eval('#hosp-layer .hosp-mark', (els) => els.map((e) => e.dataset.fac));
const hosp = (page, fn, arg) => page.evaluate(fn, arg);
const settle = (page, ms = 200) => page.waitForTimeout(ms);

async function open(mode, url, viewport, hash = '') {
  const context = await browser.newContext({ viewport, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  const requests = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('request', (r) => requests.push(r.url()));
  await page.goto(url + hash);
  await page.waitForSelector('#map svg path', { timeout: 60000 });
  await page.waitForFunction(() => state.ready && !state.loading, null, { timeout: 60000 });
  await settle(page, 300);
  const dataMode = await page.evaluate(() => state.status && state.status.data_mode);
  if (dataMode !== 'live' && !args.rehearsal) {
    console.error(`${url} serves data_mode=${dataMode}; this run needs a live build.`); process.exit(2);
  }
  return { context, page, errors, requests, mode };
}

async function csvRows(page) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#hosp-csv')]);
  const lines = fs.readFileSync(await dl.path(), 'utf8').trim().split('\r\n');
  const header = lines[0].split(',');
  // Values used here (IDs, statuses, coordinates) never contain commas or quotes.
  return lines.slice(1).map((l) => {
    const cells = l.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((c) => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"'));
    return Object.fromEntries(header.map((h, i) => [h, cells[i]]));
  });
}

async function shot(page, name) { await page.screenshot({ path: path.join(dir, `${name}.png`) }); }

async function finish(app, label) {
  report.check(app.errors.length === 0, `${label}: no page errors`, app.errors.slice(0, 5));
  await app.context.close();
}

async function directory(mode, url) {
  report.section(`${mode}: Hospitals entry and directory`);
  const app = await open(mode, url, DESKTOP);
  const { page } = app;
  report.check(await page.isVisible('#hosp-entry') && !app.requests.some((r) => /data\/hospitals\/|api\/hospitals/.test(r)),
    'the census page offers a visible "Hospitals" entry, and nothing hospital-related is requested before it is used');
  await page.click('#hosp-entry');
  await page.waitForSelector('#hosp-summary', { timeout: 60000 });
  await settle(page);
  report.check(await page.evaluate(() => location.hash) === '#hospitals'
    && await page.evaluate(() => document.activeElement.id) === 'hosp-title',
  'the entry opens the directory at #hospitals and moves focus to its heading');

  const reg = await hosp(page, () => HospitalLayer._state.reg);
  const c = reg.reports.counts;
  report.note('registry', { retrieval: reg.retrieval_manifest_id, data_mode: reg.data_mode, schema: reg.schema_version,
    hospitals: c.hospital_sites, extensions: c.extension_sites, sites: c.hospital_family_sites,
    roles: c.sites_by_role, hospitals_by_type: c.hospitals_by_type, extensions_by_type: c.extensions_by_type,
    map: reg.reports.locations.by_map_status });
  report.check(reg.reports.checks.every((k) => k.passed), 'every registry reconciliation check passed',
    reg.reports.checks.filter((k) => !k.passed).map((k) => k.check_id));

  // 1. Default: hospitals only, divisions included and labelled.
  const filtered = await hosp(page, () => HospitalLayer._state.filtered.map((s) => [s.fac_id, s.type_group, s.site_role]));
  report.check(!(await page.isChecked('#hosp-ext')) && filtered.length === c.hospital_sites
    && filtered.every(([, g]) => g === 'hospital'),
  'by default the directory lists exactly the hospitals, no extension site', `${filtered.length} of ${c.hospital_sites}`);
  const summary = await text(page, '#hosp-summary');
  report.check(summary.startsWith(`${c.hospital_sites.toLocaleString('en-US')} of ${c.hospital_sites.toLocaleString('en-US')} hospitals match`)
    && summary.includes(`${c.extension_sites.toLocaleString('en-US')} extension sites are not shown`),
  'the summary names its set: hospitals, with the extension count stated', summary.slice(0, 160));
  const main = reg.sites.find((s) => s.fac_id === MAIN);
  if (!main) { report.check(false, `HFIS site ${MAIN} is in the registry`); await finish(app, mode); return; }
  const divIds = main.linked_divisions; const extIds = main.linked_extensions;
  const independent = reg.sites.filter((s) => s.main_site_status === 'listed' && s.main_site_fac_id === MAIN);
  report.check(divIds.length === WANT_DIV && extIds.length === WANT_EXT
    && independent.length === WANT_DIV + WANT_EXT
    && independent.filter((s) => s.site_role === 'hospital_division').length === WANT_DIV,
  `HFIS ${MAIN} has ${WANT_EXT} extension sites and ${WANT_DIV} hospital division(s), recounted from every site's main-site link`,
  { divisions: divIds, extensions: extIds.length });
  const ids = new Set(filtered.map(([id]) => id));
  report.check(ids.has(MAIN) && divIds.every((d) => ids.has(d)) && !extIds.some((e) => ids.has(e)),
    `default view: HFIS ${MAIN} and its division(s) are listed; its extension sites are not`);
  const m0 = await marks(page);
  const expectedMapIds = reg.sites.filter((site) => ids.has(site.fac_id)
    && site.map_status === 'mapped').map((site) => site.fac_id).sort();
  const statewide = await page.evaluate(() => state.catalog.statewide);
  report.check(!extIds.some((e) => m0.includes(e)) && m0.every((f) => ids.has(f)),
    'default map: markers come only from the listed hospitals');
  if (statewide) {
    report.check(await page.evaluate(() => state.scope === 'nys' && state.level === 'county')
      && JSON.stringify(m0.sort()) === JSON.stringify(expectedMapIds),
    'the Hospitals entry draws every mappable hospital statewide', m0.length);
  }
  const csv0 = await csvRows(page);
  report.check(csv0.length === filtered.length && csv0.every((r) => r.type_group === 'hospital')
    && csv0.some((r) => r.hfis_fac_id === MAIN && r.site_role === 'hospital'),
  'default CSV: exactly the listed hospitals, with roles', `${csv0.length} rows`);

  // 2. Search within hospitals, then the county filter.
  await page.fill('#hosp-q', main.name.slice(0, 12)); await settle(page);
  const searched = await hosp(page, () => HospitalLayer._state.filtered.map((s) => s.type_group));
  report.check(searched.length > 0 && searched.every((g) => g === 'hospital'), 'search covers hospitals by default', `${searched.length} results`);
  await page.fill('#hosp-q', ''); await page.selectOption('#hosp-county', main.county_fips); await settle(page);
  const inCounty = await hosp(page, () => HospitalLayer._state.filtered.map((s) => s.county_fips));
  report.check(inCounty.length > 0 && inCounty.every((f) => f === main.county_fips), `the county filter keeps only ${main.county_name} hospitals`, `${inCounty.length}`);

  // 3. The profile: every linked site, divisions and extensions apart.
  await page.click(`#hosp-rows button[data-fac="${MAIN}"]`); await settle(page, 400);
  report.check(await page.evaluate(() => location.hash) === `#hospitals/site/${MAIN}`, 'the profile has its own address');
  const listedDiv = await page.$$eval('#hosp-detail ul[data-role="hospital_division"] li', (l) => l.map((x) => x.dataset.fac));
  const listedExt = await page.$$eval('#hosp-detail ul[data-role="extension"] li', (l) => l.map((x) => x.dataset.fac));
  report.check(JSON.stringify(listedDiv) === JSON.stringify(divIds) && JSON.stringify(listedExt) === JSON.stringify(extIds),
    `the profile lists ${WANT_DIV} division(s) and ${WANT_EXT} extension sites, each by HFIS ID, under separate headings`);
  await page.waitForFunction(() => !/Loading…/.test(document.getElementById('hosp-cert').textContent), null, { timeout: 30000 });
  const det = await text(page, '#hosp-detail');
  const bedRows = await page.$$eval('#hosp-cert table tbody tr', (r) => r.length);
  report.check(bedRows === main.certified_beds.length && /rows updated/.test(det) && !/total beds/i.test(det),
    'certified bed records are listed one by one with the certification source date, never totalled',
    `${bedRows} bed records; ${main.certification_rows} certification rows`);
  report.check(/No CMS record linked|CMS reporting entity/.test(det), 'the CMS part of the profile is present (candidate or none)');
  await shot(page, `${mode}-profile-main`);

  // 4. Child -> main and Back.
  const ext = extIds[0];
  await page.click(`#hosp-detail button[data-open-fac="${ext}"]`); await settle(page, 300);
  const extText = await text(page, '#hosp-detail');
  report.check(extText.includes('Hospital extension site') && extText.includes(`HFIS ${MAIN}`)
    && await page.evaluate(() => location.hash) === `#hospitals/site/${ext}`,
  'an extension profile is labelled and links back to its main site');
  if (divIds.length) {
    await page.click(`#hosp-detail button[data-open-fac="${MAIN}"]`); await settle(page, 300);
    await page.click(`#hosp-detail button[data-open-fac="${divIds[0]}"]`); await settle(page, 300);
    const divText = await text(page, '#hosp-detail');
    report.check(divText.includes('Hospital division') && divText.includes(`HFIS ${MAIN}`), 'the division profile is labelled "Hospital division" and links to its main site');
  }
  await page.goBack(); await settle(page, 400);
  report.check(await hosp(page, () => HospitalLayer._state.pick) === MAIN,
    'Back returns to the previous profile', await page.evaluate(() => location.hash));

  // 5. Include extension sites: table, CSV and profile agree.
  await page.selectOption('#hosp-county', ''); await settle(page);
  await page.check('#hosp-ext'); await settle(page, 300);
  const all = await hosp(page, () => HospitalLayer._state.filtered.length);
  report.check(all === c.hospital_family_sites, 'including extension sites lists every site', `${all}`);
  const csv1 = await csvRows(page);
  const children = csv1.filter((r) => r.main_site_fac_id === MAIN && r.main_site_status === 'listed').map((r) => r.hfis_fac_id).sort();
  const mainRow = csv1.find((r) => r.hfis_fac_id === MAIN);
  report.check(csv1.length === all && JSON.stringify(children) === JSON.stringify([...divIds, ...extIds].sort())
    && mainRow.linked_extension_fac_ids === extIds.join('; ') && mainRow.linked_division_fac_ids === divIds.join('; '),
  `CSV, table and profile agree: ${WANT_DIV + WANT_EXT} linked sites, the same IDs`);
  report.check(mainRow.operators === main.operators.map((o) => o.name).join('; '), 'the operator list matches the profile', mainRow.operators);

  // 6. A withheld point: the first not-drawn site among the linked sites, else in the same county.
  const withheld = reg.sites.find((s) => s.main_site_fac_id === MAIN && s.map_status !== 'mapped')
    || reg.sites.find((s) => s.county_fips === main.county_fips && s.map_status !== 'mapped');
  if (!withheld) {
    report.note(`no withheld site in ${main.county_name}`);
  } else {
    report.note('withheld site used', { fac_id: withheld.fac_id, name: withheld.name, map_status: withheld.map_status });
    await page.fill('#hosp-q', withheld.fac_id); await settle(page);
    const cell = await text(page, `#hosp-rows tr:has(button[data-fac="${withheld.fac_id}"]) td[data-label="Location"]`);
    await page.click(`#hosp-rows button[data-fac="${withheld.fac_id}"]`); await settle(page, 300);
    const wd = await text(page, '#hosp-detail');
    const row = (await csvRows(page)).find((r) => r.hfis_fac_id === withheld.fac_id);
    report.check(cell.startsWith('Not mapped') && wd.includes(withheld.map_reason) && !(await marks(page)).includes(withheld.fac_id)
      && row && row.map_status === withheld.map_status && row.map_reason === withheld.map_reason
      && String(row.latitude) === String(withheld.lat ?? '') && String(row.longitude) === String(withheld.lon ?? ''),
    `withheld HFIS ${withheld.fac_id}: no marker; table, details and CSV give the status, reason and published coordinates`, cell);
    await page.fill('#hosp-q', ''); await settle(page);
  }

  // 7. Markers equal the plan; the four counts add up.
  const plan = await page.evaluate(() => {
    const p = mapPlan(HospitalLayer._state.filtered, (() => { const s = scopeGeoids(state.scope, 'county'); return s && s.length ? s : null; })());
    return { drawn: p.drawn.map((s) => s.fac_id).sort(), unlocated: p.unlocated, conflict: p.conflict, outside: p.outside, n: HospitalLayer._state.filtered.length };
  });
  const m1 = (await marks(page)).sort();
  report.check(JSON.stringify(m1) === JSON.stringify(plan.drawn)
    && plan.drawn.length + plan.unlocated + plan.conflict + plan.outside === plan.n,
  'markers are exactly the drawable sites, and drawn + outside + conflict + unlocated = the filtered list',
  { drawn: plan.drawn.length, outside: plan.outside, conflict: plan.conflict, unlocated: plan.unlocated });
  await shot(page, `${mode}-directory-with-extensions`);

  // 8. A hospital with no CMS candidate stays usable; the CMS list keeps its own count.
  const lonely = reg.sites.find((s) => s.type_group === 'hospital' && !(s.cms_candidates || []).length);
  if (lonely) {
    await page.fill('#hosp-q', lonely.fac_id); await settle(page);
    const cms = await text(page, `#hosp-rows tr:has(button[data-fac="${lonely.fac_id}"]) td[data-label="CMS entity candidate"]`);
    await page.click(`#hosp-rows button[data-fac="${lonely.fac_id}"]`); await settle(page, 300);
    report.check(cms === 'No CMS record linked' && (await text(page, '#hosp-detail h3')) === lonely.name.replace(/\s+/g, ' ').trim(),
      `HFIS ${lonely.fac_id}, with no CMS record, is listed and its profile opens`);
    await page.fill('#hosp-q', ''); await settle(page);
  }
  await page.click('#hosp-tab-cms'); await settle(page);
  const cmsSummary = await text(page, '#hosp-cms-summary');
  report.check(cmsSummary.startsWith(`${c.cms_ny_rows.toLocaleString('en-US')} CMS reporting entities`) && /never counted as HFIS sites/.test(cmsSummary),
    'the CMS reporting-entity list is kept, with its own count');
  await page.click('#hosp-tab-sites'); await settle(page);

  // 9. Off restores the census view and drops the hospital address.
  await page.uncheck('#hosp-toggle'); await settle(page);
  report.check((await marks(page)).length === 0 && await page.isHidden('#hospitals')
    && await page.evaluate(() => location.hash) === '', 'turning the layer off removes every marker and the hospital address');
  await finish(app, `${mode} directory`);

  // 10. A profile address opens directly.
  report.section(`${mode}: profile address`);
  const direct = await open(mode, url, DESKTOP, `#hospitals/site/${MAIN}`);
  await direct.page.waitForSelector(`#hosp-detail ul[data-role="extension"] li`, { timeout: 60000 }).catch(() => null);
  report.check(await direct.page.isChecked('#hosp-toggle') && (await text(direct.page, '#hosp-detail h3')) === main.name.replace(/\s+/g, ' ').trim(),
    `#hospitals/site/${MAIN} opens the layer and that profile`);
  if (statewide && main.map_status === 'mapped') {
    report.check((await marks(direct.page)).includes(MAIN),
      'a direct profile address draws the selected hospital on the statewide map', MAIN);
  }
  await finish(direct, `${mode} profile address`);
}

async function keyboard(mode, url) {
  report.section(`${mode}: keyboard only at 390 CSS px`);
  const app = await open(mode, url, NARROW);
  const { page } = app;
  const tabTo = async (pred, what, max = 400, back = false) => {
    for (let i = 1; i <= max; i += 1) {
      await page.keyboard.press(back ? 'Shift+Tab' : 'Tab');
      // eslint-disable-next-line no-new-func
      if (await page.evaluate(new Function(`const el = document.activeElement; return (${pred});`))) return i;
    }
    report.check(false, `keyboard reaches ${what}`); return null;
  };
  await tabTo("el.id === 'hosp-entry'", 'the Hospitals entry');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#hosp-summary', { timeout: 60000 }); await settle(page);
  report.check(await page.evaluate(() => document.activeElement.id) === 'hosp-title', 'Enter on the entry focuses the directory heading');
  await tabTo("el.id === 'hosp-ext'", 'the extension switch');
  await page.keyboard.press('Space'); await settle(page, 300);
  report.check(await page.isChecked('#hosp-ext') && await page.evaluate(() => document.activeElement.id) === 'hosp-ext',
    'Space includes extension sites and focus stays on the switch');
  await tabTo("el.id === 'hosp-q'", 'the search', 40, true);
  await page.keyboard.type(MAIN); await settle(page);
  await tabTo(`el.matches('#hosp-rows button[data-fac]')`, 'a directory row');
  await page.keyboard.press('Enter'); await settle(page, 300);
  report.check(await page.evaluate(() => document.activeElement.id) === 'hosp-detail', 'Enter opens the profile and moves focus to it');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  report.check(overflow <= 1, 'no horizontal overflow at 390 px', `${overflow}px`);
  report.check(await page.evaluate(() => document.activeElement !== document.body), 'focus never fell back to the page body');
  await page.$eval('#hosp-detail', (el) => el.scrollIntoView());
  await shot(page, `${mode}-390-profile`);
  await finish(app, `${mode} keyboard`);
}

for (const [mode, url] of targets) {
  await directory(mode, url);
  await keyboard(mode, url);
}
await browser.close();
const body = report.write({
  run_at: new Date().toISOString(), targets: Object.fromEntries(targets), rehearsal: args.rehearsal,
  site: MAIN, expected_extensions: WANT_EXT, expected_divisions: WANT_DIV,
  browser: 'Chromium via Playwright (headless)',
});
console.log(`\n${body.failures} failing check(s). Report: ${path.join(dir, 'report.md')}`);
process.exit(body.failures ? 1 : 0);
