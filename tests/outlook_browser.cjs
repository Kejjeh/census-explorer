'use strict';
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  for(const width of [375,1360]){
   const p=await browser.newPage({viewport:{width,height:850}}),errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   p.setDefaultTimeout(5000);
   await p.goto('http://127.0.0.1:8020/intelligence/five-year.html');
   assert.equal(await p.locator('#list button').count(),118);
   await p.selectOption('#filter','7');
   assert.equal(await p.locator('#list button').count(),164);
   const check=async n=>{
     const [file]=await Promise.all([p.waitForEvent('download'),p.click('#export')]);
     assert.equal(fs.readFileSync(await file.path(),'utf8').trim().split('\n').length,n+1);
   };
   await check(820);
   await p.fill('#query','Jamaica');
   assert.equal(await p.locator('#list button').count(),1);
   await p.click('[data-i="3"]');
   await p.fill('#query','no such hospital');
   assert.equal(await p.locator('#list button').count(),0);
   await p.fill('#query','');
   for(let i=0;i<4;i++){
    await p.click('[data-i="'+i+'"]');
    await p.evaluate(()=>{
     for(const b of document.querySelectorAll('#list button')){
      b.click();
      if(!document.querySelector('#focus .stamp').textContent.includes(b.dataset.code)||
         /NaN|undefined|Infinity/.test(document.querySelector('#focus').textContent))throw Error(b.dataset.code);
     }
     if(document.documentElement.scrollWidth>innerWidth)throw Error('screen overflow');
    });
   }
   await p.click('#tab1');
   await check(65);
   for(let i=0;i<13;i++){
    await p.selectOption('#issuer',String(i));
    assert.equal(await p.locator('#auditDetail tbody tr').count(),5);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   }
   assert.deepEqual(errors,[]);
   console.log('Outlook verified at',width);
   await p.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
