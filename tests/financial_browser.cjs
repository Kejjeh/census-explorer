'use strict';
// Stage only the prior public data and the reviewed source subtree on loopback.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const base='http://127.0.0.1:8020/intelligence/';
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const issues=[];
  for(const width of [1360,375]){
   const page=await browser.newPage({viewport:{width,height:896}});
   page.setDefaultTimeout(10000);
   page.on('pageerror',err=>issues.push(String(err)));
   await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:8020/')?r.continue():r.abort());
   page.on('response',response=>{if(response.status()>=400)console.log(response.status(),response.url())});
   const check=async(route,selector)=>{
     if(route)await page.goto(base+'#'+route+'?site=1176');
     try{
       if(route)await page.locator('#tabs [aria-current][data-tab="'+route+'"]').waitFor();
       await page.locator('#panel '+selector).first().waitFor({state:'visible'});
       assert.equal(await page.locator('#retry').count(),0);
       const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
       if(overflow>2)issues.push(width+'px '+route+' overflow '+overflow+'px');
       console.log(width,route||'dashboard',overflow,(await page.locator('#panel').innerText()).slice(0,80).replaceAll('\n',' '));
     }catch(e){console.log('Failed',width,route,issues,(await page.locator('#panel').innerText()).slice(0,430));throw e}
   };
   await page.goto(base);
   await check('','.filings');
   assert.equal(await page.locator('.filings tbody tr').count(),127);
   const metrics=await page.evaluate(()=>({bytes:performance.getEntriesByType('resource').reduce((sum,r)=>sum+r.decodedBodySize,0),time:performance.now()}));
   console.log('Local staged initialization, uncompressed resource bytes and milliseconds',metrics);
   await page.keyboard.press('/');
   assert.equal(await page.locator('#jump').evaluate(n=>document.activeElement===n),true);
   await page.fill('#jump','1176');await page.press('#jump','Enter');
   await page.waitForURL(/#overview\?site=1176/);
   await page.click('#bookmark');
   await check('accounts','#ac-pool');
   await check('funding','#fund-line');
   await page.fill('#direct-n','10');
   assert.match(await page.innerText('#direct-total'),/3,370 gross/);
   await page.selectOption('#direct-rate','2025-2');
   assert.match(await page.innerText('#direct-total'),/4,440 gross/);
   await page.selectOption('#site','1165');
   await page.getByRole('heading',{name:/ACR year 2/}).waitFor();
   await page.selectOption('#site','1186');
   await page.waitForURL(/site=1186/);
   await page.locator('#directed').waitFor({state:'detached'});
   await check('finance','#payer-profile');
   await check('projection','[data-run="cost"]');
   const original=await page.innerText('[data-ledger]');
   await page.click('[data-run="cost"]');
   assert.notEqual(await page.innerText('[data-ledger]'),original);
   await page.click('[data-run="flat"]');
   assert.equal(await page.innerText('[data-ledger]'),original);
   await check('benchmarks','.bm');
   await check('markets','[data-mc="overlay"]');
   await page.selectOption('[data-mc="overlay"]','poverty_share');
   assert.match(await page.locator('svg.mcCounties').getAttribute('aria-label'),/poverty/i);
   await check('evidence','h2');
   assert.match(await page.innerText('#panel'),/commercial revenue/);
   await check('studio','#ask');
   await page.click('[data-example="0"]');
   assert.equal(await page.locator('.filings tbody tr').count(),5);
   const down=page.waitForEvent('download');await page.click('#csv');
   const file=await down;
   assert.equal(require('fs').readFileSync(await file.path(),'utf8').split('\r\n').length,6);
   await page.selectOption('#st-group','watch');
   assert.equal(await page.locator('.filings tbody tr').count(),1);
   await page.click('.scope summary');await page.fill('#make input','Local test');await page.click('#make button');
   await page.reload();await page.selectOption('#st-group','1');
   assert.equal(await page.locator('.filings tbody tr').count(),1);
   await page.click('#clear');await page.selectOption('#st-x','commercial');
   assert.equal(await page.locator('.cloud circle').count(),105);
   await page.selectOption('#st-metric','op');
   assert.equal(await page.locator('.cloud circle').count(),105);
   assert.equal(await page.locator('.cloud circle[fill="#ab431f"]').count(),38);
   await page.click('[data-year="2015"]');
   assert.equal(await page.locator('#st-year').inputValue(),'2015');
   await check('outlook','#level');
   await check('signals','#sigYear');
   await check('services','#serviceID');
   await check('scenarios','h2');
   await check('brief','h2');
   await check('methods','.howto');
   await page.close();
  }
  assert.deepEqual(issues,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
