'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../../web/hospital-compare.js'),B=require('../../web/hospital-scorecard.js');
// Site 2 joined certificate A in 2023. Site 4 files on its own but shares a certificate in the directory.
const links={
  withheld:id=>({2:[2021,2022],4:[2021,2022,2023]})[id]||[],
  covers:(id,year)=>!links.withheld(id).includes(+year),
  apply(data){data.sites['4'].certificate=null;data.sites['4'].ccn='D';return data},
};
const catalog=()=>C.reviewSites({cms_sites:{Old:['4']},sites:{
  '1':{name:'Main',system:'S',certificate:'A',ccn:'M'},'2':{name:'Joined',system:'S',certificate:'A',ccn:'M'},
  '3':{name:'Other',system:'S',certificate:'B',ccn:'N'},'4':{name:'Separate',system:'S',certificate:'A',ccn:'M'}}},links);
const raw={'2022':{A:[10,''],B:[30,'']},'2023':{A:[12,''],B:[40,'']}};

test('a filing from before a site joined the certificate is withheld',()=>{
  const {sites}=catalog(),data=C.reviewRows(raw,sites,links);
  const point=(id,year)=>C.pointFor(data,year,C.seriesFor(sites,{anchor:id,peers:[],tab:'payer'})[0]);
  assert.equal(point('1','2022')[0],10);
  assert.equal(point('2','2022')[0],null);
  assert.match(point('2','2022')[1],/withheld/);
  assert.equal(point('2','2023')[0],12);
  assert.equal(point('4','2023')[0],null);
  assert.deepEqual(raw['2022'],{A:[10,''],B:[30,'']});
});
test('a filing counts once in the peer median, whichever site it is read through',()=>{
  const {sites}=catalog(),data=C.reviewRows(raw,sites,links);
  const bench=(anchor,year)=>C.annualBenchmarks(sites,{anchor,peers:[],scope:'all',tab:'payer'},[year],data)[year];
  assert.deepEqual([bench('3','2023').value,bench('3','2023').count,bench('3','2023').possible],[12,1,1]);
  assert.deepEqual([bench('1','2023').value,bench('1','2023').possible],[40,1]);
  assert.match(bench('1','2023').details.find(g=>g.ids.includes('2')).why,/Shares/);
  // In 2022 site 2 was not on the certificate, so the main hospital's filing is a peer.
  assert.deepEqual([bench('2','2022').value,bench('2','2022').count,bench('2','2022').possible],[20,2,2]);
});
test('system totals add a filing only when it covered members and nobody else',()=>{
  const {rosterTotals}=require('../../web/hospital-systems.js');
  const cat={payer_groups:['X','Y'],payer_labels:{'self pay':'Y'},sites:{
    '1':{system:'S',certificate:'A'},'2':{system:'S',certificate:'A'},'3':{system:'S',certificate:'B'},
    '5':{system:'',certificate:'B'},'6':{system:'S',certificate:'A'}}};
  const review={table:{notes:{6:['site not open']}},
    covers:(id,year)=>!(({2:[2022],5:[2022],6:[2022,2023]})[id]||[]).includes(+year)};
  const rows={A:[10,[6,4],['Self Pay '],[true,true]],B:[5,[5,0],[],[true,true]]};
  const totals=year=>rosterTotals(cat,['1','2','3','6'],rows,year,review);
  // 2022: site 2 filed elsewhere and still counts as expected. Site 5 was not yet on certificate B.
  assert.deepEqual(totals('2022'),[15,[11,4],2,3,[false,true],'A B']);
  // 2023: certificate B also covers a hospital outside the system, so its total is left out.
  assert.deepEqual(totals('2023'),[10,[6,4],1,2,[false,true],'A']);
});
test('Medicare lookups and the scorecard follow the reviewed links',()=>{
  const data=catalog();
  assert.deepEqual(data.cms_sites,{M:['1','2'],N:['3'],D:['4']});
  const sites={'1':{system:'S',certificate:'A'},'2':{system:'S',certificate:'A'}};
  assert.deepEqual(B.systemReporters(B.sitesInYear(sites,'2022',links),'S','certificate'),
    {missing:['2'],groups:[{key:'A',ids:['1'],outside:[]}]});
  assert.deepEqual(B.systemReporters(B.sitesInYear(sites,'2023',links),'S','certificate').groups[0].ids,['1','2']);
});
