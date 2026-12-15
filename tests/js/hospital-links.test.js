'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const links=require('../../intelligence/links.js');

test('sites with their own filing lose the current-certificate join',()=>{
  const data={sites:{'1306':{certificate:'7002054H'},'925':{certificate:'5154001H'}}};
  for(const id of links.table.full)data.sites[id]={certificate:'TEST'};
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
});
