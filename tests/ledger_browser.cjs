'use strict';
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  for(const width of [375,1360]){
   const page=await browser.newPage({viewport:{width,height:850}});
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto('http://127.0.0.1:8020/intelligence/ledger.html');
   assert.match(await page.locator('#scenario').innerText(),/140\.003/);
   await page.locator('#cut').fill('0');
   assert.match(await page.locator('#scenario .num').innerText(),/45\.997/);
   await page.selectOption('#org','wyc');
   assert.equal(await page.locator('#cut').isDisabled(),true);
   assert.equal(await page.evaluate(()=>{
    let k=0;
    const get=id=>document.getElementById(id);
    for(const a of get('org').options)for(const y of get('year').options)for(const z of get('program').options){
     get('org').value=a.value;get('year').value=y.value;get('program').value=z.value;
     get('program').dispatchEvent(new Event('input'));
     if(!get('entity').textContent.includes(a.text)||get('trend').querySelectorAll('tbody tr').length!==4||
       !get('debt').querySelector('a')||/NaN|undefined/.test(document.body.textContent)||
       document.documentElement.scrollWidth>innerWidth)throw Error('Bad render '+a.value+y.value+z.value);
     k++;
    }
    return k;
   }),120);
   assert.deepEqual(errors,[]);
   console.log('120 ledger states passed at',width);
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
