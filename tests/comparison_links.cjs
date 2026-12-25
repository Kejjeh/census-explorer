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
const covered={};
for(const r of csv('financial_links.csv'))(covered[r.pfi]??={})[r.year]=r.status==='covered'?r.certificate:'';
const medicare=Object.fromEntries(csv('medicare_links.csv').map(r=>[r.pfi,r.ccn]));

const catalog=read('index.json'),mix=catalog.mixes.payer.services.find(m=>m.label.includes('Adults & peds discharges'));
const raw=read(mix.file),{sites}=C.reviewSites(catalog,links),data=C.reviewRows(raw,sites,links);
let shown=0;
for(const [id,years] of Object.entries(covered)){
  const filer=C.seriesFor(sites,{anchor:id,peers:[],tab:'payer'})[0];
  const provider=C.seriesFor(sites,{anchor:id,peers:[],tab:'cms_outcomes'})[0];
  assert.equal(provider.key||'',medicare[id],id+' Medicare provider');
  for(const [year,certificate] of Object.entries(years)){
    if(!data[year])continue;
    const value=data[year][filer.key],expected=certificate?raw[year][certificate]:undefined;
    if(certificate)assert.equal(value,expected,`${id} ${year}`);
    else assert.ok(!value||value[0]===null,`${id} ${year} shows another hospital's filing`);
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

// Without the review, the page's arithmetic must give the published totals. With it, only covered filings count.
const systems=read('systems-index.json'),{rosterTotals}=require(path.join(site,'hospital-systems.js'));
const published=read('index.json'),current=read('index.json'),open={table:{notes:{}},covers:()=>true};
links.apply(current);
let same=0,changed=0;
for(const service of systems.services.filter(s=>s.category==='payer')){
  const totals=read(service.file),rows=read(published.mixes.payer.services.find(m=>m.label===service.label).file);
  for(const [year,{fixed}] of Object.entries(totals))for(const [key,old] of Object.entries(fixed)){
    const ids=systems.fixed[key],before=rosterTotals(published,ids,rows[year],year,open);
    assert.deepEqual(before.slice(0,5),old.slice(0,5),`${service.label} ${year} ${key}`);same++;
    const now=rosterTotals(current,ids,rows[year],year,links),filings=now[5].split(' ').filter(Boolean);
    for(const filing of filings)assert.ok(ids.some(id=>covered[id][year]===filing),`${key} ${year} ${filing}`);
    assert.equal(now[0],filings.reduce((n,f)=>n+rows[year][f][0],0));
    changed+=now[0]!==old[0];
  }
}
console.log(`${same} published system totals reproduced. The review changes ${changed} of them.`);
console.log(`${shown} audited payer totals and ${Object.values(medicare).filter(Boolean).length} Medicare links on the comparison pages match the review.`);
