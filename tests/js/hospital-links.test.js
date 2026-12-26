'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const links=require('../../intelligence/links.js');

test('sites with their own filing lose the current-certificate join',()=>{
  const data={sites:{'1306':{certificate:'7002054H'},'925':{certificate:'5154001H'}}};
  for(const id of [...links.table.full,...Object.keys(links.table.medicare.ccn)])data.sites[id]={certificate:'TEST',ccn:'330234'};
  data.sites['1324'].certificate='7002002H';
  assert.throws(()=>links.apply({sites:{}}),/does not match/);
  links.apply(data);
  assert.equal(data.sites['1324'].certificate,null);
  assert.equal(data.sites['1324'].hfisCertificate,'7002002H');
  assert.equal(data.sites['1306'].certificate,'7002054H');
  assert.equal(links.covers('1324',2024),false);
  assert.equal(links.covers('1306',2022),false);
  assert.equal(links.covers('1306',2023),true);
  assert.equal(links.covers('925',2010),true);
  assert.match(links.note('1324'),/7001041H/);
  assert.equal(links.apply(data),data);
  // Westchester's Medicare provider does not cover St. Anthony. A site that opened in December 2025 has none.
  assert.equal(data.sites['704'].ccn,'330205');
  assert.equal(data.sites['15897'].ccn,null);
  assert.equal(data.sites['1324'].ccn,'330234');
  assert.match(links.medicareNote('704'),/its own provider/);
  assert.equal(links.medicareNote('1306'),'');
});

test('scope is labelled from each filing year, not from the current site count',()=>{
  assert.equal(links.describe('245','5151001H',2015),'2015 filing linked to this site only among current directory sites');
  assert.equal(links.describe('245','5151001H',2024),'2024 filing linked to 3 current directory sites');
  assert.equal(links.changes('5151001H',2010,2024),'2010–2017: 1 site; 2018–2019: 2 sites; 2020–2024: 3 sites');
  // St Joseph's filed separately until 2019: its history never borrows Arnot Ogden's count.
  assert.equal(links.describe('118','0701000H',2015),'2015 filing withheld for this site');
  assert.equal(links.describe('116','0701000H',2015),'2015 filing linked to this site only among current directory sites');
  assert.equal(links.describe('116','0701000H',2024),'2024 filing linked to 2 current directory sites');
  assert.equal(links.linked('0701000H',2019).n,1);
  assert.equal(links.linked(null,2024).n,0);
  // A constant history needs no change note. Unreviewed (synthetic) certificates say "currently linked".
  const constant=Object.keys(links.table.sites).find(c=>new Set(Object.values(links.table.sites[c])).size===1&&Object.keys(links.table.sites[c]).length===15);
  assert.equal(links.changes(constant,2010,2024),'');
  const fake={sites:{a:{certificate:'X1'},b:{certificate:'X1'}}};
  assert.deepEqual(links.linked('X1',2015,fake),{n:2,current:true});
  assert.match(links.describe('a','X1',2015,fake),/2 currently linked sites/);
});
