'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const H=require('../../web/hospital-peers.js');
function row(id,value,county='Albany',unit='per 1000',version='2024') {
  return [id,'Hospital '+id,'Measure',value,20,2,'','','',unit,version,county,'County','Current HFIS match'];
}
test('restricts peer median to compatible year slice, unit, version and geography',()=>{
  const a=row('1','0'),b=row('2','10'),c=row('3','5','Kings');
  const s=H.peerSlice([a,b,c,row('4','100','Albany','%'),row('5','100','Albany','per 1000','v1')],H.measureKey(a),'Albany','County');
  assert.equal(s.median,5);assert.equal(s.filtered.length,2);
});
test('missing, repeated IDs and disputed filings excluded without erasing published rows',()=>{
  const a=row('1','0'),b=row('2','99'),c=row('2','1'),d=row('3',''),e=row('4','100');e[13]='Disputed filing';
  const s=H.peerSlice([a,b,c,d,e,row('',600)],H.measureKey(a),'','');
  assert.equal(s.filtered.length,6);assert.equal(s.median,0);assert.deepEqual(s.filtered.filter(s.usable),[a]);
  assert.equal(H.median([]),null);assert.equal(H.numeric('Not Available'),null);
});
test('exact identifier and multi-column restrictions preserve codes and numeric sorting',()=>{
  const row=['0001','Example','Major',12];
  assert.equal(H.matches(row,'1','0',true),false);
  assert.equal(H.matches(row,'0001','0',true)&&H.matches(row,'major','2',true),true);
  assert.equal(H.matches(row,'missing','',false),false);
  assert.ok(H.cmp('10','2',false)>0);assert.ok(H.cmp('','2',true)>0);
  assert.equal(H.csvCell('=9'),'"\'=9"');assert.equal(H.csvCell(-2),'"-2"');
});

test('optional shortlist benchmark uses only eligible selected reporters',()=>{
  const rows=[row('1',2),row('2',8),row('3',12),row('4','')];
  const group=H.peerSlice(rows,H.measureKey(rows[0]),'','');
  const picked=new Set(['1','2','4']);
  assert.deepEqual(H.benchmarkFor(group,picked,true),{count:2,value:5});
  assert.deepEqual(H.benchmarkFor(group,picked,false),{count:3,value:8});
  assert.deepEqual(H.benchmarkFor(group,new Set(),true),{count:0,value:null});
});
