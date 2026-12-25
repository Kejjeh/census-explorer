/* Compare every hospital's figures on the staged comparison and scorecard pages with the link review. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const site=path.resolve(process.argv[2]),{csv}=require('./atlas_page.cjs');
const links=require(path.join(site,'intelligence/links.js'));
const C=require(path.join(site,'hospital-compare.js')),B=require(path.join(site,'hospital-scorecard.js'));
const read=name=>JSON.parse(fs.readFileSync(path.join(site,'data/hospitals/compare',name),'utf8'));

for(const page of ['compare','scorecard']){
  const html=fs.readFileSync(path.join(site,`hospital-${page}.html`),'utf8');
  assert.ok(html.indexOf('intelligence/links.js')>0&&html.indexOf('intelligence/links.js')<html.indexOf(`hospital-${page}.js`),page);
}
const covered={},statuses={};
for(const r of csv('financial_links.csv')){
  (covered[r.pfi]??={})[r.year]=r.status==='covered'?r.certificate:'';
  statuses[r.pfi+' '+r.year]=r.status;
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
      // A hospital with a certificate always gets a reason, never 'no verified identifier'.
      const [,why]=C.pointFor(data,year,filer),status=statuses[id+' '+year];
      if(filer.key)assert.match(why,{'withheld: site not open':/not opened/,'withheld: separate filing':/filed separately/,
        'withheld: filer is another hospital':/covers another/,'no filing':/^No (filing under|matching result)/}[status],`${id} ${year}`);
      else assert.equal(status,'no filing',id);
      reasons+=Boolean(filer.key);
    }
    shown+=Number.isFinite(value?.[0]);
  }
}
const board=links.apply(read('scorecard-index.json')).sites;
for(const id of Object.keys(board)){
  assert.equal(board[id].ccn||'',medicare[id],id+' scorecard provider');
  for(const [year,certificate] of Object.entries(covered[id])){
    const own=B.sitesInYear(board,year,links)[id].certificate||'';
    if(certificate)assert.equal(own,certificate);
    else assert.ok(!own||!raw[year]?.[own],`${id} ${year} scorecard filing`);
  }
}

// The peer count must match the evidence table from every starting hospital, in every scope and year.
const reporter=new Map();
for(const r of csv('financial_links.csv')){
  if(r.status==='withheld: site not open')continue;
  reporter.set(r.pfi+' '+r.year,r.status.startsWith('withheld')?'own '+r.pfi:r.certificate);
}
let views=0;
for(const anchor of Object.keys(sites))for(const scope of ['system','nearby','local','all']){
  const state={anchor,peers:[],scope,radius:25,tab:'payer'},ids=C.cohortSites(sites,state),years=Object.keys(raw);
  const bench=C.annualBenchmarks(sites,state,years,data);
  for(const year of years){
    const own=reporter.get(anchor+' '+year),expected=new Set(ids.map(id=>reporter.get(id+' '+year)).filter(Boolean));
    expected.delete(own);
    assert.equal(bench[year].possible,expected.size,`${anchor} ${scope} ${year}`);views++;
  }
}
console.log(`${views} peer counts match the review. ${reasons} empty site-years give the right reason.`);
console.log(`${shown} audited payer totals and ${Object.values(medicare).filter(Boolean).length} Medicare links on the comparison pages match the review.`);
