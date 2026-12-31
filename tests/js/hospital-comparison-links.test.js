'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../../web/hospital-compare.js'),B=require('../../web/hospital-scorecard.js');
// Site 2 joined certificate A in 2023. Site 4 files on its own but shares a certificate in the directory.
const links={
  withheld:id=>({2:[2021,2022],4:[2021,2022,2023],5:[2021,2022],6:[2023],7:[2021,2022]})[id]||[],
  open:(id,year)=>!(links.table.opened[id]>+year),
  table:{sites:{A:{2021:1,2022:1,2023:3},B:{2021:1,2022:1,2023:1}},notes:{2:['separate filing'],4:['separate filing'],5:['site not open'],6:['separate filing'],7:['filer is another hospital']},opened:{5:2023,7:2023}},
  covers:(id,year)=>!links.withheld(id).includes(+year),
  apply(data){
    data.sites['4'].ccn='D';
    for(const id of ['4','6'])if(data.sites[id]){data.sites[id].hfisCertificate=data.sites[id].certificate;data.sites[id].certificate=null}
    return data;
  },
};
const catalog=(extra={})=>C.reviewSites({cms_sites:{Old:['4']},sites:{
  '1':{name:'Main',system:'S',certificate:'A',ccn:'M'},'2':{name:'Joined',system:'S',certificate:'A',ccn:'M'},
  '3':{name:'Other',system:'S',certificate:'B',ccn:'N'},'4':{name:'Separate',system:'S',certificate:'A',ccn:'M'},...extra}},links);
// Site 5 opened in 2023 on certificate A.
const withClinic=()=>catalog({'5':{name:'New',system:'S',certificate:'A',ccn:'M'}});
const raw={'2022':{A:[10,''],B:[30,'']},'2023':{A:[12,''],B:[40,'']}};

test('a filing from before a site joined the certificate is withheld',()=>{
  const {sites}=catalog(),data=C.reviewRows(raw,sites);
  const point=(id,year)=>C.pointFor(data,year,C.seriesFor(sites,{anchor:id,peers:[],tab:'payer'})[0]);
  assert.equal(point('1','2022')[0],10);
  assert.equal(point('2','2022')[0],null);
  assert.match(point('2','2022')[1],/withheld/);
  assert.equal(point('2','2023')[0],12);
  assert.equal(point('4','2023')[0],null);
  assert.deepEqual(raw['2022'],{A:[10,''],B:[30,'']});
});
test('a filing counts once in the peer median, whichever site it is read through',()=>{
  const {sites}=catalog(),data=C.reviewRows(raw,sites);
  const bench=(anchor,year)=>C.annualBenchmarks(sites,{anchor,peers:[],scope:'all',tab:'payer'},[year],data)[year];
  assert.deepEqual([bench('3','2023').value,bench('3','2023').count,bench('3','2023').possible],[12,1,2]);
  assert.deepEqual([bench('1','2023').value,bench('1','2023').possible],[40,2]);
  assert.match(bench('1','2023').details.find(g=>g.ids.includes('2')).why,/Shares/);
  // In 2022 site 2 was not on the certificate, so the main hospital's filing is a peer.
  assert.deepEqual([bench('2','2022').value,bench('2','2022').count,bench('2','2022').possible],[20,2,3]);
});
test('the number of possible reporters does not depend on the starting hospital',()=>{
  const {sites}=withClinic(),data=C.reviewRows(raw,sites);
  const bench=(anchor,year)=>C.annualBenchmarks(sites,{anchor,peers:[],scope:'all',tab:'payer'},[year],data)[year];
  // 2022 has four reporters: A, B, and sites 2 and 4, which filed separately. Site 5 had not opened.
  for(const anchor of ['1','2','3','4'])assert.equal(bench(anchor,'2022').possible,3,anchor);
  assert.equal(bench('5','2022').possible,4);
  // 2023 has three: A with sites 1, 2 and 5, then B, then site 4.
  for(const anchor of ['1','2','3','4','5'])assert.equal(bench(anchor,'2023').possible,2,anchor);
  const why=id=>bench('3','2022').details.find(g=>g.ids.includes(id)).why;
  assert.match(why('2'),/filed separately/);
  assert.match(why('4'),/filed separately/);
  assert.match(why('5'),/not opened/);
});
test('a hospital that had not opened is not a possible reporter, whatever its withheld reason',()=>{
  // Site 7 took over certificate B in 2023. Another hospital filed under it before.
  const {sites}=catalog({'7':{name:'Successor',system:'S',certificate:'B',ccn:'N'}}),data=C.reviewRows(raw,sites);
  const possible=year=>C.annualBenchmarks(sites,{anchor:'3',peers:[],scope:'all',tab:'payer'},[year],data)[year].possible;
  assert.deepEqual([possible('2022'),possible('2023')],[3,2]);
  const point=C.pointFor(data,'2022',C.seriesFor(sites,{anchor:'7',peers:[],tab:'payer'})[0]);
  assert.match(point[1],/covers another hospital/);
});
test('the scorecard says why a member has no filing',()=>{
  assert.deepEqual(B.missingFilers(['2','4','5','9'],'2022',links),{withheld:['2','4'],unopened:['5'],unverified:['9']});
});
test('a hospital whose certificate was cleared says why in every year',()=>{
  // Site 6 is on certificate Z, which filed only in 2023, for another hospital.
  const {sites}=catalog({'6':{name:'Cleared',system:'S',certificate:'Z',ccn:'M'}});
  const data=C.reviewRows({'2022':raw['2022'],'2023':{...raw['2023'],Z:[99,'']}},sites);
  const point=(id,year)=>C.pointFor(data,year,C.seriesFor(sites,{anchor:id,peers:[],tab:'payer'})[0]);
  assert.match(point('4','2022')[1],/filed separately/);
  assert.match(point('6','2022')[1],/^No filing/);
  assert.deepEqual([point('6','2023')[0],/filed separately/.test(point('6','2023')[1])],[null,true]);
  const b=C.annualBenchmarks(sites,{anchor:'3',peers:[],scope:'all',tab:'payer'},['2022'],data)['2022'];
  assert.match(b.details.find(g=>g.ids.includes('6')).why,/^No filing/);
  assert.equal(b.possible,4);
  // A site without a Medicare number keeps its own message.
  assert.match(C.pointFor({'2022':{}},'2022',{key:''})[1],/No verified/);
  const board={'6':{certificate:null,hfisCertificate:'Z'}};
  assert.equal(B.sitesInYear(board,'2022',links)['6'].certificate,'Z');
  assert.equal(B.sitesInYear(board,'2023',links)['6'].certificate,null);
});
test('system totals add a filing only when it covered members and nobody else',()=>{
  const {rosterTotals}=require('../../web/hospital-systems.js');
  const cat={payer_groups:['X','Y'],payer_labels:{'self pay':'Y'},sites:{
    '1':{system:'S',certificate:'A'},'2':{system:'S',certificate:'A'},'3':{system:'S',certificate:'B'},
    '5':{system:'',certificate:'B'},'6':{system:'S',certificate:'A'},'7':{system:'S',certificate:'C'}}};
  // Site 6 opened in 2024. Site 7 opened in 2023 on a certificate with no earlier filing.
  const review={open:(id,year)=>!(({6:2024,7:2023})[id]>+year),
    covers:(id,year)=>!(({2:[2022],5:[2022],6:[2022,2023]})[id]||[]).includes(+year)};
  const rows={A:[10,[6,4],['Self Pay '],[true,true]],B:[5,[5,0],[],[true,true]]};
  const totals=year=>rosterTotals(cat,['1','2','3','6','7'],rows,year,review);
  // 2022: site 2 filed elsewhere and still counts as expected. Site 5 was not yet on certificate B.
  assert.deepEqual(totals('2022'),[15,[11,4],2,3,[false,true],'A B']);
  // 2023: certificate B also covers a hospital outside the system, so its total is left out.
  assert.deepEqual(totals('2023'),[10,[6,4],1,3,[false,true],'A']);
});
test('a service the filer did not report is not called a missing filing',()=>{
  const {sites}=catalog(),data=C.reviewRows({'2021':{},'2023':{B:[5,'']}},sites);
  const point=(id,year)=>C.pointFor(data,year,C.seriesFor(sites,{anchor:id,peers:[],tab:'payer'})[0]);
  // Certificate A filed in 2023 and covered site 2, but this table has no row for it.
  assert.deepEqual(point('2','2023'),[null,'No matching result published for this reporter']);
  assert.match(point('2','2021')[1],/filed separately/);
});
test('Medicare lookups and the scorecard follow the reviewed links',()=>{
  const data=catalog();
  assert.deepEqual(data.cms_sites,{M:['1','2'],N:['3'],D:['4']});
  const sites={'1':{system:'S',certificate:'A'},'2':{system:'S',certificate:'A'}};
  assert.deepEqual(B.systemReporters(B.sitesInYear(sites,'2022',links),'S','certificate'),
    {missing:['2'],groups:[{key:'A',ids:['1'],outside:[]}]});
  assert.deepEqual(B.systemReporters(B.sitesInYear(sites,'2023',links),'S','certificate').groups[0].ids,['1','2']);
});
