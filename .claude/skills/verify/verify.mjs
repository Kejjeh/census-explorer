// Uses the three real products the way a person would, and compares what the
// screen says with answers worked out by hand.
//
//   node .claude/skills/verify/verify.mjs              all three
//   node .claude/skills/verify/verify.mjs census       Census Explorer and its hospital directory, on invented data
//   node .claude/skills/verify/verify.mjs intelligence Hospital Intelligence, on the committed public release
//   node .claude/skills/verify/verify.mjs reviews      the support ledger and five-year review pages
//
// Offline: the only server is our own, on loopback. jsdom has no layout engine,
// so nothing here sees CSS; SKILL.md step 3 covers that.
// Exit 0 all passed, 1 a check failed, 2 jsdom, Python or the pinned release is missing.
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import { webcrypto } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

process.exitCode = 1;       // until the last line says otherwise: a run that dies early has not passed
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
const CACHE = process.env.CE_VERIFY_DEPS || join(homedir(), '.cache', 'census-explorer-verify');
const PARTS = ['census', 'intelligence', 'reviews'];
const wanted = process.argv[2] ? [process.argv[2]] : PARTS;
if (!PARTS.includes(wanted[0])) { console.error(`Unknown part "${wanted[0]}". Use one of: ${PARTS.join(', ')}`); process.exit(1); }

const missing = (text) => { console.error(text); process.exit(2); };
if (!existsSync(join(CACHE, 'node_modules', 'jsdom'))) missing(`jsdom is missing. It stays outside the repo, which has no dependencies:\n  npm install --prefix "${CACHE}" jsdom@31`);
const python = ['python3', 'python'].find((p) => spawnSync(p, ['-c', 'import sys; sys.exit(sys.version_info < (3, 11))']).status === 0);
if (!python) missing('Python 3.11 or newer is missing.');
// The published data that Hospital Intelligence reads: the same commit the preview stages.
const PIN = readFileSync(join(ROOT, 'census_explorer', 'hospital_preview.py'), 'utf8').match(/^PAGES = '([0-9a-f]{40})'/m)?.[1];
const git = (...a) => spawnSync('git', ['-C', ROOT, ...a], { maxBuffer: 1 << 28, env: { ...process.env, GIT_NO_LAZY_FETCH: '1' } });
if (wanted.includes('intelligence') && git('cat-file', '-e', `${PIN}^{commit}`).status !== 0) {
  missing(`The pinned public release is not in this clone. This one command downloads it:\n  git fetch --no-tags --depth=1 origin ${PIN}`);
}
const { JSDOM, VirtualConsole, requestInterceptor } = createRequire(join(CACHE, 'x.js'))('jsdom');

let failed = 0; let passed = 0;
const check = (name, ok, got) => {
  if (ok) { passed += 1; console.log(`  ok    ${name}`); } else { failed += 1; console.log(`  FAIL  ${name}${got === undefined ? '' : `\n          got: ${JSON.stringify(got)}`}`); }
};
const same = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), got);
const has = (name, got, ...want) => check(name, want.every((w) => got.includes(w)), got.slice(0, 500));
const problems = [];
process.on('unhandledRejection', (e) => problems.push(`unhandled rejection: ${e?.message || e}`));

// Opens one page. `answer(url, init)` gives {status, type, body} or null for an address it doesn't know.
async function visit(label, url, answer, run) {
  console.log(`\n${label}`);
  const unknown = new Set(); const opened = []; const saved = [];
  const serve = async (raw, init) => {
    const u = new URL(raw, url); const a = await answer(u, init);
    if (!a) unknown.add(u.href);
    return new Response(a ? a.body : 'not known', { status: a ? a.status : 404, headers: { 'Content-Type': a?.type || 'text/plain' } });
  };
  const first = await answer(new URL(url));
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (e) => problems.push(`page error: ${e.message}`));
  for (const level of ['error', 'warn']) virtualConsole.on(level, (...a) => problems.push(`console.${level}: ${a.map((x) => x?.message || x).join(' ')}`));
  const { window } = new JSDOM(String(first.body), {
    url, pretendToBeVisual: true, runScripts: 'dangerously', virtualConsole,
    resources: { interceptors: [requestInterceptor((r) => serve(r.url))] },
    beforeParse(w) {
      w.fetch = serve;
      Object.defineProperty(w, 'crypto', { value: webcrypto });
      Object.assign(w, { TextDecoder, TextEncoder, structuredClone, Blob, scrollTo() {}, open(u) { opened.push(String(u)); return null; } });
      w.Element.prototype.scrollIntoView = () => {};
      // A download: keep the file's text and name in place of saving it.
      w.URL.createObjectURL = (b) => { saved.push({ text: b.text() }); return `blob:verify/${saved.length}`; };
      w.URL.revokeObjectURL = () => {};
      const click = w.HTMLAnchorElement.prototype.click;
      w.HTMLAnchorElement.prototype.click = function () { if (this.download) saved.at(-1).name = this.download; else click.call(this); };
    },
  });
  const { document } = window; const $ = (s) => document.querySelector(s);
  const text = (n) => ((typeof n === 'string' ? $(n) : n)?.textContent || '').replace(/\s+/g, ' ').trim();
  const p = {
    window, document, $, text, opened, saved, $$: (s) => [...document.querySelectorAll(s)],
    click(s) { const e = typeof s === 'string' ? $(s) : s; if (!e) throw new Error(`nothing to click: ${s}`); e.click(); },
    set(s, v, type = 'change') { const e = $(s); if (!e) throw new Error(`no control: ${s}`); e.value = v; e.dispatchEvent(new window.Event(type, { bubbles: true })); },
    rows: (s) => [...document.querySelectorAll(`${s} tr`)].map((tr) => [...tr.children].map(text)),
    async until(what, fn, ms = 6000) {
      const end = Date.now() + ms;
      while (Date.now() < end) { if (fn()) { check(what, true); return; } await new Promise((r) => setTimeout(r, 10)); }
      check(`${what} (waited ${ms / 1000} s)`, false, text('main').slice(0, 300));
    },
    // Everything logged since the last call belongs to the step that just ran.
    quiet(step) {
      const bad = problems.splice(0);
      if ($('.planted')) bad.push('markup from outside data was rendered');
      const shown = document.body.cloneNode(true); shown.querySelectorAll('script').forEach((e) => e.remove());
      const slip = shown.textContent.replaceAll('undefined, not zero', '').match(/.{0,40}(\bNaN\b|\bundefined\b|\[object ).{0,20}/);
      if (slip) bad.push(`the page shows "${slip[0]}"`);
      check(`${step}: no errors, warnings, NaN or planted markup`, !bad.length, bad.slice(0, 4));
    },
  };
  try { await run(p); } catch (e) { check('the visit gets to its end', false, e?.message || String(e)); }
  if (problems.length) p.quiet('left over');
  same('every address it asked for is one the site is known to use', [...unknown], []);
  window.close();
}

/* ---------- 1. Census Explorer and the hospital directory, on world.py's invented rows ---------- */

async function census() {
  const child = spawn(python, ['-B', join(HERE, 'world.py')], { stdio: ['pipe', 'pipe', 'inherit'] });
  const ended = new Promise((r) => child.on('close', r));
  const line = await Promise.race([new Promise((r) => child.stdout.once('data', r)), ended]);
  let world; try { world = JSON.parse(line); } catch { check('world.py builds the invented data and starts the service', false, String(line)); return; }
  const url = `http://127.0.0.1:${world.port}/`;
  const answer = async (u, init) => {
    if (u.origin !== new URL(url).origin) return null;
    const r = await fetch(u, init && { method: init.method, headers: init.headers, body: init.body });
    if (r.status === 404) return null;
    return { status: r.status, type: r.headers.get('content-type'), body: Buffer.from(await r.arrayBuffer()) };
  };

  console.log('\nhospitals build, on invented HFIS and CMS rows');
  same('the command finishes, and none of its own checks failed', [world.build.exit, /PASS /.test(world.build.said), /FAIL /.test(world.build.said)], [0, true, false]);
  // Nine rows: 0101 is on two of them and the adult home is not a hospital, so 7 sites from 8 rows.
  has('it counts sites, not rows, and tells a division from a clinic', world.build.said, '9 rows, 8 in the hospital family -> 7 sites (5 hospitals, of which 1 list another hospital as main site; 2 extension sites)',
    '4 main hospitals + 1 hospital divisions + 2 extension sites = 7 sites');

  await visit('Census Explorer: five invented counties', url, answer, async ({ window, document, $, $$, text, click, set, rows, until, quiet, opened, saved }) => {
    const table = () => rows('#table-body').map((r) => r.slice(0, 3));
    const measure = (words) => click($$('#topic-groups [role="option"]').find((e) => text(e).startsWith(words)));
    await until('the first map and table draw', () => table().length === 5);
    // 300 of 1,000; 600 of 2,000; 100 of 500. The totals carry no sampling error, so the margins are 25/1,000, 30/2,000 and 15/500.
    same('shares and margins, highest first; an unknown is "no data", never zero', table(), [
      ['Bronx', '30.0%', '± 2.5 points'], ['Brooklyn (Kings County)', '30.0%', '± 1.5 points'], ['Staten Island (Richmond County)', '20.0%', '± 3.0 points'],
      ['Manhattan (New York County)', 'no data', '—'], ['Queens', 'no data', '—']]);
    const why = Object.fromEntries(rows('#table-body').map((r) => [r[0], r[3]]));
    has('a zero denominator is explained', why['Manhattan (New York County)'], 'undefined, not zero');
    has('and so is a value the Bureau withheld', why.Queens, 'too few sample cases');
    has('the page keeps the whole period', text('#release-value'), '2019-2023 ACS');
    measure('Naturalised share');
    // 400 of 600, 60 of 100, 150 of 300. Margin: sqrt(m² - share² x M²) / total, so sqrt(484 - 400)/600, sqrt(121 - 81)/100, sqrt(324 - 156.25)/300.
    await until('another measure replaces every number', () => JSON.stringify(table().slice(0, 3)) === JSON.stringify([
      ['Brooklyn (Kings County)', '66.7%', '± 1.5 points'], ['Staten Island (Richmond County)', '60.0%', '± 6.3 points'], ['Bronx', '50.0%', '± 4.3 points']]));
    has('and its denominator', text('#denominator-line'), 'foreign-born');
    click($$('#table-head button').find((b) => text(b) === 'Estimate'));
    same('sorting the other way still keeps unknowns last', table().map((r) => r[1]), ['50.0%', '60.0%', '66.7%', 'no data', 'no data']);
    click('#table-body tr[data-geoid="36005"]');
    has('picking a row shows its counts', text('#place-card'), 'Bronx', '50.0%', '150', '300');
    click('#btn-export');
    await until('Export lists its files', () => /data\.csv/.test(text('#export-files')));
    const dir = text('#export-where').match(/Written to (\S+) in/)?.[1];
    const csv = dir && existsSync(join(world.root, dir, 'data.csv')) ? readFileSync(join(world.root, dir, 'data.csv'), 'utf8') : '';
    const [head, ...lines] = csv.trim().split(/\r?\n/).map((l) => l.match(/("([^"]|"")*"|[^",]*)(,|$)/g).map((c) => c.replace(/,$/, '')));
    const cells = (geoid) => { const l = lines.find((r) => r.includes(geoid)); return l && ['estimate', 'estimate_status', 'numerator', 'denominator'].map((k) => l[head.indexOf(k)]); };
    same('the export has the same share and counts', cells('36005')?.map((v) => (v === 'ok' ? v : Number(v))), [50, 'ok', 150, 300]);
    same('and an unknown is empty there, not zero', cells('36061')?.slice(0, 2), ['', 'unavailable']);
    click('#btn-brief');
    const brief = opened.length ? String((await answer(new URL(opened[0], url)))?.body) : '';
    check('the brief gives the same share and period', brief.includes('50.0%') && brief.includes('2019-2023 ACS'), opened);
    quiet('census');

    console.log('  -- the hospital directory');
    check('the hospital layer is off until asked for', $('#hospitals').hidden && !$$('.hosp-mark').length);
    click('#hosp-toggle');
    const list = () => $$('#hosp-rows tr').map((tr) => text(tr.querySelector('button')));
    const cell = (fac, col) => text($(`#hosp-rows button[data-fac="${fac}"]`).closest('tr').querySelector(`[data-label="${col}"]`));
    const marks = () => $$('.hosp-mark').map((e) => e.dataset.fac).sort();
    const options = (id) => [...$(id).options].slice(1).map(text);
    const BIRCH = 'Birch <i class="planted">x</i> Hospital';
    const hospitals = ['Alder General', BIRCH, 'Cedar Hospital', 'Gorse Pavilion', 'Dogwood Hospital'];      // by county, then name
    const everySite = ['=Alder Clinic', 'Alder General', BIRCH, 'Holly Clinic', 'Cedar Hospital', 'Gorse Pavilion', 'Dogwood Hospital'];
    await until('it opens on the five hospitals, one row a site, by county and name', () => JSON.stringify(list()) === JSON.stringify(hospitals));
    has('invented records say so', text('.hosp-fixture'), 'SYNTHETIC HOSPITAL DATA');
    has('the count says what it leaves out, and what the map leaves out', text('#hosp-summary'), '5 of 5 hospitals match', '2 extension sites are not shown', 'all 7 sites',
      '3 are drawn on the map; 1 lies in counties outside the mapped area; 1 is not drawn because the published point lies outside the listed county');
    same('only sites whose point lies in their listed county are drawn', marks(), ['0101', '404', '707']);
    same('one whose point is elsewhere says so', cell('303', 'Location'), 'Not mapped: published point is in Kings County, not the listed Bronx');
    same('a division names its main hospital, and is marked on the map', [cell('707', 'Type'), $$('.hosp-mark.division').map((e) => e.dataset.fac)], ['HospitalHospital division of HFIS 0101', ['707']]);
    same('the menus count hospitals only', [options('#hosp-role'), options('#hosp-county')], [['Main hospitals (4)', 'Hospital divisions (1)'], ['Bronx (2)', 'Kings (2)', 'St. Lawrence (1)']]);
    set('#hosp-role', 'hospital_division');
    same('the role filter', [list(), marks()], [['Gorse Pavilion'], ['707']]);
    set('#hosp-role', ''); set('#hosp-county', '36005');
    same('the county filter uses the county HFIS lists', list(), ['Alder General', BIRCH]);
    same('and the map follows it', marks(), ['0101']);
    set('#hosp-county', '');

    click('#hosp-ext');
    same('extension sites join when asked for', list(), everySite);
    same('on the map too, as squares', [marks(), $$('rect.hosp-mark').map((e) => e.dataset.fac)], [['0101', '404', '707', '808'], ['808']]);
    has('and in every count', [text('#hosp-summary'), ...options('#hosp-role'), ...options('#hosp-county'), text('#hosp-csv')].join(' | '),
      '7 of 7 sites match', '(5 hospitals and 2 extension sites in all)', '1 has no published location', 'Extension sites (2)', 'Bronx (4)', 'Download these 7 sites');
    same('a site without a point says so', cell('202', 'Location'), 'Not mapped: no location published');
    set('#hosp-role', 'extension');
    same('extension sites alone', list(), ['=Alder Clinic', 'Holly Clinic']);
    click('#hosp-ext');
    same('hiding them again drops that filter, not every hospital', list(), hospitals);
    set('#hosp-q', '0101', 'input');
    same('search finds the HFIS number, leading zero and all', list(), ['Alder General']);
    set('#hosp-q', '', 'input');
    click('#hosp-rows button[data-fac="0101"]');
    await until('its certificate loads', () => rows('#hosp-cert').length > 1);
    same('beds: ten, a real zero, and a blank that is not a zero', rows('#hosp-cert').slice(1).map((r) => [r[0], /^\d+$/.test(r[1]) ? r[1] : /not a|no count|blank|missing/i.test(r[1]) ? 'unknown' : r[1]]).sort(),
      [['Intensive Care', '10'], ['Maternity', '0'], ['Pediatric', 'unknown']]);
    has('the CMS number is a candidate, not a match', text('#hosp-detail'), 'CCN 330001: Candidate (unreviewed)', 'None is a confirmed match');
    check('and its star rating is not put on the site', !/\d of 5/.test(text('#hosp-detail')));
    const linked = (role) => $$(`#hosp-detail ul[data-role="${role}"] li`).map((e) => e.dataset.fac);
    same('the profile lists the sites that name it, division and clinics apart', [linked('hospital_division'), linked('extension')], [['707'], ['202', '808']]);
    has('and counts them', text('#hosp-detail'), 'Linked sites: 3 list this site as their main site', '1 hospital division and 2 extension sites');
    same('it has its own address', window.location.hash, '#hospitals/site/0101');
    click('#hosp-ext-from-profile');
    same('and offers to include its clinics in the list', [list(), $('#hosp-ext').checked, Boolean($('#hosp-ext-from-profile'))], [everySite, true, false]);
    click('#hosp-detail [data-open-fac="202"]');
    has('its clinic opens from it, and points back', text('#hosp-detail'), '=Alder Clinic', 'Hospital extension site of Alder General (HFIS 0101)', 'same address only; not a candidate');
    window.history.back();
    await until('Back returns to the hospital', () => text('#hosp-detail h3') === 'Alder General' && window.location.hash === '#hospitals/site/0101');
    click('#hosp-rows button[data-fac="505"]');
    has('St. Lawrence gets its own county code, not Seneca\'s', text('#hosp-detail'), 'St. Lawrence (FIPS 36089');
    click('#hosp-tab-cms');
    same('CMS ratings stay on the CMS list', $$('#hosp-cms-table [data-label="Overall rating"]').map(text).sort(), ['4 of 5', 'Not available']);
    click('#hosp-cms-table button[data-ccn="33009F"]');
    has('a missing rating gives the CMS reason', text('#hosp-detail'), 'Not available', 'Footnote 19');
    click('#hosp-tab-sites');
    click('#hosp-csv');
    const file = saved[0] ? { ...saved[0], text: await saved[0].text } : { text: '' };
    check('the CSV has all seven sites and is named as synthetic', file.text.trim().split('\r\n').length === 8 && /SYNTHETIC/.test(file.name), file.name);
    has('with each role and link, and no name that can run as a formula', file.text, '\r\n0101,Alder General,Hospital,hospital,hospital,,,is_main_site,707,202; 808,100 Main St,',
      "\r\n202,'=Alder Clinic,Hospital Extension Clinic,extension,extension,0101,Alder General,listed,,,", '\r\n707,Gorse Pavilion,Hospital,hospital,hospital_division,0101,Alder General,listed,,,');
    click('#hosp-toggle');
    check('turning it off removes it all, the address too', $('#hospitals').hidden && !$$('.hosp-mark').length && window.location.hash === '', window.location.hash);
    quiet('directory');
  });

  await visit('A link straight to one hospital', `${url}#hospitals/site/707`, answer, async ({ window, $, $$, text, click, until, quiet }) => {
    await until('it turns the layer on and opens that profile', () => $('#hosp-toggle').checked && text('#hosp-detail h3') === 'Gorse Pavilion');
    has('a division says whose', text('#hosp-detail'), 'Hospital division of Alder General (HFIS 0101)', 'HFIS lists this main site: Alder General (HFIS 0101)');
    click('#hosp-detail .hosp-role ~ [data-open-fac="0101"]');
    same('and leads there', text('#hosp-detail h3'), 'Alder General');
    window.location.hash = '#hospitals/site/9999';
    await until('an unknown number says so, and shows nobody else', () => /HFIS site 9999 is not in this registry/.test(text('#hosp-detail')) && !$('#hosp-detail h3'));
    click('#hosp-entry');
    await until('the Hospitals button goes back to the directory', () => window.location.hash === '#hospitals' && /Choose a site/.test(text('#hosp-detail')) && $$('#hosp-rows tr').length === 5);
    window.location.hash = '#map';
    await until('and leaving the address turns the layer off', () => $('#hospitals').hidden && !$('#hosp-toggle').checked);
    quiet('linked profile');
  });

  // Someone edits one of the built files. The service must refuse the pair.
  const cert = join(world.root, 'data', 'processed', 'hospitals', 'certification.json');
  writeFileSync(cert, readFileSync(cert, 'utf8').replace('Intensive Care', 'Intensive Cars'));
  await visit('The same page after a built hospital file was changed by hand', url, answer, async ({ text, $$, click, until, quiet }) => {
    await until('the census page still works', () => $$('#table-body tr').length === 5);
    click('#hosp-toggle');
    await until('the directory refuses to show', () => /does not match its index/.test(text('#hospitals')) && !$$('#hosp-rows tr').length);
    quiet('changed file');
  });
  child.stdin.end();
  await ended;
}

/* ---------- 2. Hospital Intelligence, on the committed public release ---------- */

const types = { js: 'text/javascript', css: 'text/css', json: 'application/json', html: 'text/html' };
const site = 'http://localhost:8020/';
const kept = new Map();
const release = (change = {}) => (u) => {
  const name = u.pathname.slice(1).replace(/\/$/, '/index.html');
  if (u.origin !== new URL(site).origin) return null;
  if (!kept.has(name)) {
    // This checkout's pages, and the pinned release's data, as hospital_preview.py stages them.
    const own = /^(intelligence|models)\//.test(name);
    const file = join(ROOT, name);
    kept.set(name, own ? (existsSync(file) ? readFileSync(file) : null) : ((r) => (r.status === 0 ? r.stdout : null))(git('cat-file', 'blob', `${PIN}:${name}`)));
  }
  const body = kept.get(name);
  return body && { status: 200, type: types[name.split('.').pop()], body: change[name] ? change[name](String(body)) : body };
};

async function intelligence() {
  await visit('Hospital Intelligence: the December 2026 release', `${site}intelligence/`, release(), async ({ window, $, $$, text, click, set, rows, until, quiet }) => {
    const go = async (what, hash, fn) => { window.location.hash = hash; await until(what, fn); };
    const stat = (label) => { const s = $$('#panel .stat').find((e) => text(e.querySelector('.statlabel')) === label); return s && [text(s.querySelector('strong')), text(s.querySelector('small'))]; };
    await until('the dashboard checks its sources and opens', () => text('#title') === 'Executive dashboard' && $$('#panel .filings tbody tr').length > 0);
    const registry = JSON.parse(release()(new URL('data/hospitals/registry.json', site)).body);
    const kinds = ['Hospital', 'Primary Care Hospital - Critical Access Hospital', 'Rural Emergency Hospital'];
    const hospitals = registry.sites.filter((s) => kinds.includes(s.type)).map((s) => s.fac_id).sort();
    same('the picker holds the 218 HFIS hospitals and no extension clinic', [hospitals.length, $$('#site option').map((o) => o.value).sort().join() === hospitals.join()], [218, true]);
    quiet('dashboard');

    set('#jump', '1176', 'input');
    $('#jump').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await until('a facility number typed in the search opens that hospital', () => text('#title') === 'SBH Health System' && stat('Inpatient stays'));
    // The release has 14,411 stays in 2024 and 14,116 in 2023; 8,368 were Medicaid. Its filing lost 82,733,986 on 496,361,647.
    same('stays and the change', stat('Inpatient stays'), ['14,411', '+295 vs 2023 · PFI 1176']);
    same('Medicaid share', stat('Medicaid share')[0], '58.1%');
    same('service margin', stat('Patient service margin')[0], '-16.7%');
    same('staffed beds', stat('Acute beds')[0], '307');
    await go('a hospital that reports zero beds reads 0', '#overview?site=1138', () => /Blythedale/.test(text('#title')) && stat('Acute beds')?.[0] === '0');
    await go('one with no bed report reads as unknown, never 0', '#overview?site=102', () => /Chautauqua/.test(text('#title')) && stat('Acute beds')?.[0] === '—');
    same('and so do its missing 2024 stays', stat('Inpatient stays'), ['—', '— vs 2023 · PFI 102']);
    quiet('overview');

    await go('Finances opens', '#finance?site=1176', () => stat('Net patient revenue'));
    same('revenue, expense and result agree with the filing', ['Net patient revenue', 'Patient service expense', 'Service result'].map((k) => stat(k)[0]), ['$496.4M', '$579.1M', '−$82.7M']);
    await go('Accounts opens', '#accounts?site=1176', () => /Operating income/.test(text('#panel')));
    // -82,733,986 + 100,063,683 other revenue = 17,329,697.
    has('and the bridge adds up', text('#panel'), '−$82,733,986', '+$100,063,683', '$17,329,697');
    set('#site', '1165');
    await until('the hospital menu keeps the view and changes the hospital', () => text('#title') === 'Jacobi Medical Center' && /7000002H/.test(text('#panel')));
    check('nothing of the last hospital is left', !text('#panel').includes('17,329,697'));
    await go('a wrong facility number falls back to a real one', '#overview?site=999999', () => text('#title') === 'SBH Health System');
    quiet('finances');

    await go('the sustainability test opens', '#support?site=1176', () => $('#su-year'));
    const left = () => text('#panel').match(/leaves (\d+) of (\d+) tested/)?.slice(1);
    const tested = left();
    set('#su-year', '2010');
    await until('a year before the programs existed has nobody to test, not zeros', () => /No eligible/.test(text('#panel')));
    click('#su-reset');
    await until('and Reset goes back', () => tested && JSON.stringify(left()) === JSON.stringify(tested));
    quiet('sustainability');
  });

  await visit('The same page when a published data file has changed', `${site}intelligence/`,
    release({ 'atlas.html': (t) => t.replace('SBH Health System', 'SBH Health Systen') }), async ({ text, $, until, quiet }) => {
      await until('it refuses to show any number', () => /source release has changed/.test(text('#panel')) && $('#tools').hidden);
      quiet('changed release');
    });
}

/* ---------- 3. the two review pages, which carry their own data ---------- */

async function reviews() {
  await visit('Support ledger', `${site}intelligence/ledger.html`, release(), async ({ $, $$, text, set, quiet }) => {
    // docs/platform/evidence/support_ledger.csv, One Brooklyn: 2025 made 45.997 with 186.000 of VAPAP; 2022 lost 13.674 with 365.300.
    has('2025 without VAPAP', text('#scenario'), '$45.997', '$186.000', '−$140.003');
    set('#year', '2022', 'input'); set('#cut', '50', 'input');
    has('2022 with half of it', text('#scenario'), '−$13.674', '$182.650', '−$196.324');
    set('#year', '2024', 'input');
    has('an audited zero says it is zero', text('#scenario'), 'The audit shows zero for this line.');
    set('#org', 'flu', 'input');
    has('an amount nobody published is not zero', text('#scenario'), 'No verified amount');
    check('and cannot be withdrawn', $('#cut').disabled && text('#percent') === 'unavailable' && !/\$0\.000/.test(text('#scenario')));
    // Episcopal's 2025 statement: operating result 10.561, and 97.600 of VAPAP that its note calls "received".
    set('#org', 'ehs', 'input'); set('#year', '2025', 'input'); set('#cut', '100', 'input');
    has('a judged amount says what the report states', text('#scenario'), '$10.561', '$97.600', '−$87.039', 'The note says "received"');
    quiet('ledger');
  });
  await visit('Five-year outlook', `${site}intelligence/five-year.html`, release(), async ({ $$, text, click, set, quiet }) => {
    const n = $$('#list button').length;
    check('it lists hospitals', n > 0, n);
    set('#query', 'Jamaica', 'input');
    same('search narrows it to one', $$('#list button').length, 1);
    click($$('#list button')[0]);
    has('and opens it', text('#focus').toLowerCase(), 'jamaica');
    set('#query', 'no such hospital', 'input');
    same('no match lists nothing', $$('#list button').length, 0);
    set('#query', '', 'input');
    same('clearing the search brings them back', $$('#list button').length, n);
    quiet('outlook');
  });
}

const run = { census, intelligence, reviews };
for (const part of wanted) await run[part]();
const only = wanted.length < PARTS.length ? ` (${wanted[0]} only)` : '';
console.log(`\n  ${passed} passed, ${failed} failed\n${failed ? 'VERIFY FAILED' : 'VERIFY PASSED'}${only}`);
process.exit(failed ? 1 : 0);
