'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {benchmark,changes,pct,miles,originMatrix,spreadsheet,usingPayer}=require('../../web/atlas.js');

test('paired payers exclude missing hospitals, retain reported zeroes and reconcile',()=>{
 const row=(n,v,ok=true)=>[n,[v],[],[ok]];
 const mix={a:{a:row(10,2),b:row(2,2),c:row(11,0,false)},b:{a:row(11,0),c:row(10,5)}};
 assert.deepEqual(changes(['a','b','c'],mix,'a','b',0),[{id:'a',before:2,after:0,delta:-2,all:1}]);
 assert.equal(usingPayer(mix.a.c,-1),11);
 assert.equal(pct(10,0),null);
 assert.equal(pct(null,10),null);
});
test('benchmark excludes missing values and uses ties and even median',()=>{
 assert.deepEqual(benchmark(5,[1,5,5,8,null]),{n:4,median:5,rank:2,percentile:50});
 assert.equal(benchmark(2,[0,10]).median,5);
 assert.equal(benchmark(null,[]).rank,null);
});
test('origin matrix includes unmatched in denominator and suppresses secondary cell',()=>{
 const rows=[['01',55],['2',22],['3',8],[null,15]].map(([permanent_facility_id,n])=>({zip_code_3_digits:'123',permanent_facility_id,n}));
 const r=originMatrix(rows,100,{'1':[55]});
 assert.deepEqual(r['123'],{total:100,sites:{1:55,2:22}});
 assert.throws(()=>originMatrix(rows,102,{}));
 assert.throws(()=>originMatrix(rows,100,{1:[56]}));
 assert.throws(()=>originMatrix([...rows,rows[0]],155,{}));
});
test('distances are symmetric and in miles',()=>{
 const a=[40,-74],b=[41,-74];
 assert.equal(miles(a,b),miles(b,a));assert.equal(miles(a,a),0);
 assert.ok(Math.abs(miles(a,b)-69.1)<.1);
});
test('workbook escapes reserved characters and keeps codes as strings',()=>{
 const s=spreadsheet({Test:[['001','A & B','<test>',-1,null,'=1']]});
 assert.match(s,/String">001/);assert.match(s,/A &amp; B/);assert.match(s,/&lt;test&gt;/);
 assert.match(s,/Number">-1/);assert.match(s,/String">=1/);assert.match(s,/<Cell\/>/);
});
