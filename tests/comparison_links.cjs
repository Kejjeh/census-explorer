/* Compare every hospital's figures on the staged comparison and scorecard pages with the link review. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const site=path.resolve(process.argv[2]),{csv}=require('./atlas_page.cjs');
const links=require(path.join(site,'intelligence/links.js'));
const C=require(path.join(site,'hospital-compare.js')),B=require(path.join(site,'hospital-scorecard.js'));
const read=name=>JSON.parse(fs.readFileSync(path.join(site,'data/hospitals/compare',name),'utf8'));

for(const page of ['compare','scorecard','systems']){
  const html=fs.readFileSync(path.join(site,`hospital-${page}.html`),'utf8');
  assert.ok(html.indexOf('intelligence/links.js')>0&&html.indexOf('intelligence/links.js')<html.indexOf(`hospital-${page}.js`),page);
}
const covered={},expected={},statuses={};
// The evidence table gives one status per year, and a stronger reason can hide that a site had not opened.
const opens=Object.fromEntries(JSON.parse(fs.readFileSync(path.join(site,'data/hospitals/registry.json'),'utf8')).sites
  .map(s=>[s.fac_id,s.open_date&&s.open_date!=='1901-01-01'?+s.open_date.slice(0,4):0]));
// Cobleskill, Alice Hyde, Wyoming County and Claxton-Hepburn filed before their HFIS dates, so they were open.
for(const id of ['10216','15485','15620','15684']){assert.ok(opens[id]>2010,id);opens[id]=0;}
for(const r of csv('financial_links.csv')){
  (covered[r.pfi]??={})[r.year]=r.status==='covered'?r.certificate:'';
  statuses[r.pfi+' '+r.year]=r.status;
  // One expected filer per certificate, filed or not. A site whose filing is withheld stands alone.
  if(opens[r.pfi]<=+r.year)(expected[r.pfi]??={})[r.year]=r.status.startsWith('withheld')||!r.certificate?r.pfi:r.certificate;
}
const medicare=Object.fromEntries(csv('medicare_links.csv').map(r=>[r.pfi,r.ccn]));

const catalog=read('index.json'),mix=catalog.mixes.payer.services.find(m=>m.label.includes('Adults & peds discharges'));
const raw=read(mix.file),{sites}=C.reviewSites(catalog,links),data=C.reviewRows(raw,sites);
let shown=0,reasons=0;
for(const [id,years] of Object.entries(covered)){
  const filer=C.seriesFor(sites,{anchor:id,peers:[],tab:'payer'})[0];
  const provider=C.seriesFor(sites,{anchor:id,peers:[],tab:'cms_outcomes'})[0];
  assert.equal(provider.key||'',medicare[id],id+' Medicare provider');
  for(const [year,certificate] of Object.entries(years)){
    if(!data[year])continue;
    const value=data[year][filer.key],expected=certificate?raw[year][certificate]:undefined;
    if(certificate)assert.equal(value,expected,`${id} ${year}`);
    else{
      assert.ok(!value||value[0]===null,`${id} ${year} shows another hospital's filing`);
      if(!filer.key)assert.equal(statuses[id+' '+year],'no filing',id);
    }
    shown+=Number.isFinite(value?.[0]);
  }
}
// Every empty result gives the reason the evidence table gives, in every service table. A filing that covers the
// hospital but leaves out the service is not a missing filing.
const why={'withheld: site not open':/not opened/,'withheld: separate filing':/filed separately/,
  'withheld: filer is another hospital':/covers another/,'no filing':/^No (filing under|matching result)/,covered:/^No matching result/};
let omitted=0;
for(const service of catalog.mixes.payer.services){
  const table=read(service.file),own=C.reviewRows(table,sites);
  for(const id of Object.keys(covered)){
    const filer=C.seriesFor(sites,{anchor:id,peers:[],tab:'payer'})[0];
    if(filer.key)for(const year of Object.keys(table)){
      const [value,reason]=C.pointFor(own,year,filer),status=statuses[id+' '+year];
      if(value!==null)continue;
      if(status==='covered'&&table[year][covered[id][year]])continue; // The filing's own row has no total.
      assert.match(reason,why[status],`${service.label} ${id} ${year}`);
      reasons++;omitted+=status==='covered';
    }
  }
}
assert.ok(omitted);
const board=links.apply(read('scorecard-index.json')).sites;
for(const id of Object.keys(board)){
  assert.equal(board[id].ccn||'',medicare[id],id+' scorecard provider');
  for(const [year,certificate] of Object.entries(covered[id])){
    const own=B.sitesInYear(board,year,links)[id].certificate||'';
    if(certificate)assert.equal(own,certificate);
    else assert.ok(!own||!raw[year]?.[own],`${id} ${year} scorecard filing`);
  }
}

// Without the review, the page's arithmetic must give the published totals. With it, only covered filings count.
const systems=read('systems-index.json'),{rosterTotals}=require(path.join(site,'hospital-systems.js'));
const published=read('index.json'),current=read('index.json'),unreviewed={covers:()=>true,open:()=>true};
links.apply(current);
let same=0,changed=0;
for(const service of systems.services.filter(s=>s.category==='payer')){
  const totals=read(service.file),rows=read(published.mixes.payer.services.find(m=>m.label===service.label).file);
  for(const [year,{fixed}] of Object.entries(totals))for(const [key,old] of Object.entries(fixed)){
    const ids=systems.fixed[key],before=rosterTotals(published,ids,rows[year],year,unreviewed);
    assert.deepEqual(before.slice(0,5),old.slice(0,5),`${service.label} ${year} ${key}`);same++;
    // The evidence table alone decides which filings belong to the system and how many are expected.
    const own=[...new Set(ids.map(id=>covered[id]?.[year]).filter(Boolean))];
    const due=new Set(ids.map(id=>expected[id]?.[year]).filter(Boolean));
    const filings=own.filter(f=>rows[year][f]?.[0]&&Object.keys(covered).every(id=>covered[id][year]!==f||published.sites[id].system===published.sites[ids[0]].system));
    const now=rosterTotals(current,ids,rows[year],year,links);
    assert.deepEqual([now[0],now[2],now[3],now[5]],[filings.reduce((n,f)=>n+rows[year][f][0],0),filings.length,due.size,filings.sort().join(' ')],`${service.label} ${year} ${key}`);
    changed+=now[0]!==old[0];
  }
}
console.log(`${same} published system totals reproduced. The review changes ${changed} of them.`);

// The peer count must match the evidence table from every starting hospital, in every scope and year.
let views=0;
for(const anchor of Object.keys(sites))for(const scope of ['system','nearby','local','all']){
  const state={anchor,peers:[],scope,radius:25,tab:'payer'},ids=C.cohortSites(sites,state),years=Object.keys(raw);
  const bench=C.annualBenchmarks(sites,state,years,data);
  for(const year of years){
    const due=new Set(ids.map(id=>expected[id]?.[year]).filter(Boolean));
    due.delete(expected[anchor]?.[year]);
    assert.equal(bench[year].possible,due.size,`${anchor} ${scope} ${year}`);views++;
  }
}
console.log(`${views} peer counts match the review. ${reasons} empty results give the right reason, ${omitted} of them for services a filing left out.`);
console.log(`${shown} audited payer totals and ${Object.values(medicare).filter(Boolean).length} Medicare links on the comparison pages match the review.`);
