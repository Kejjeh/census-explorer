/* Run explicitly against a built December Atlas. No browser, network or real storage. */
const fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync(process.argv[2],'utf8');
const source=html.match(/id="records">(.+?)<\/script>/s)[1];
const d=JSON.parse(source);
const ids=Object.keys(d.sites);
assert.equal(ids.length,218);assert.equal(Object.keys(d.counties).length,62);
const els={},events={},stores={};
const el=id=>els[id]??={textContent:'',innerHTML:'',focus(){},addEventListener(){}};
el('records').textContent=source;
el('hfis').textContent=html.match(/id="hfis">(.+?)<\/script>/s)[1];
global.document={getElementById:el,querySelectorAll:()=>[],addEventListener:(k,v)=>events[k]=v};
global.window={addEventListener:(k,v)=>events[k]=v,scrollTo(){}};
global.location={protocol:'file:',hash:''};
global.localStorage={getItem:k=>stores[k],setItem:(k,v)=>stores[k]=v};
const code=['intelligence/links','web/atlas-analysis','web/atlas-markets','web/atlas-exports','web/atlas'].map(name=>fs.readFileSync(require.resolve('../'+name+'.js'),'utf8').replace(/\r\n/g,'\n')).join('\n');
const app={},path=require('node:path'),root=process.argv[3];
let captured;
document.createElement=()=>({click(){}});
const mockURL={createObjectURL:blob=>{captured=blob;return 'blob:local'},revokeObjectURL(){}};
const fetchFixture=async url=>{
 const prefix='https://kejjeh.github.io/census-explorer/data/hospitals/peers/';
 assert.ok(root&&url.startsWith(prefix)&&!url.includes('..'),'Unexpected data request');
 return new Response(fs.readFileSync(path.join(root,'data','hospitals','peers',url.slice(prefix.length))));
};
require('node:vm').runInNewContext(code,{document,window,location,localStorage,URLSearchParams,TextEncoder,TextDecoder,Blob,module:app,console,
 URL:mockURL,fetch:fetchFixture,setTimeout(){},crypto:require('node:crypto').webcrypto});
const logic=app.exports;
const render=()=>el('main').innerHTML;
const go=(tab,id='1176')=>{
 location.hash='#'+tab+'/'+id; events.hashchange();
 const page=render();
 assert.ok(page.includes('<h1>'));assert.doesNotMatch(page,/\bNaN\b|\bundefined\b|\bInfinity\b|__RECORDS__|\[object Object\]/);
 return page;
};
const click=action=>events.click({target:{closest:q=>q==='[data-do]'?{dataset:{do:action}}:null}});
const change=(id,value)=>events.change({target:{id,value}});
const bronx=ids.filter(x=>d.sites[x].county==='Bronx');
const matched=logic.changes(bronx,d.mix,'2023','2024',d.groups.indexOf('Medicaid'));
assert.equal(matched.length,10);assert.equal(matched[0].id,'1176');assert.equal(matched[0].delta,-1428);
assert.equal(matched.reduce((a,r)=>a+r.delta,0),-1447);
assert.equal(matched.reduce((a,r)=>a+r.all,0),4838);
go('explore');click('bronx');assert.match(render(),/82,534/);assert.match(render(),/81,087/);
location.hash='#explore?county=all&payer=all&from=2023&to=2024';events.hashchange();
assert.match(render(),/92,710/);assert.match(render(),/73,545/);
location.hash='#explore?county=Bronx&payer=Medicaid&from=2023&to=2024';events.hashchange();
assert.match(render(),/82,534/);assert.match(render(),/81,087/);
for(const key of ['profile','systems','compare','funding','map','markets','reports','data','workforce','costs','prices','timeline','ed'])go(key);
go('markets','1176?zip=104&payer=Medicaid&year=2024&base=2019&view=change');
assert.match(render(),/Who gained share/);assert.match(render(),/635,606/);
assert.match(render(),/Load 2019 \+ 2024/);
click('mview:dual');assert.match(render(),/How do two hospitals compare/);
change('mPayer','Commercial');assert.match(render(),/521,992/);
change('mPayer','Medicare');assert.match(render(),/929,267/);
click('mview:flows');assert.match(render(),/Where did residents receive care/);
change('hospital','1169');assert.match(render(),/PFI 1169/);assert.match(render(),/929,267/);
go('markets','1176?payer=invalid&zip=bad&year=bad&view=bad');
assert.match(render(),/All payers/);assert.match(render(),/2,196,737/);
go('map');for(const layer of ['degree','beds','foreign'])change('layer',layer);
click('zoom');assert.equal((render().match(/<path data-do="county:/g)||[]).length,62);
go('profile');click('watch:1176');click('tray:1176');
assert.match(go('reports'),/Remove from watchlist/);
assert.match(go('compare'),/SBH Health System ×/);
for(const key of ['stars','rev','margin','beds','volume','share','med'])change('metric',key);
for(const key of ['saved','state','teaching','system','county'])change('peer',key);
for(const x of ids){
 go('profile',x);go('markets',x);go('reports',x);
}
assert.match(go('funding'),/244,765,302/);
assert.match(go('profile'),/82,733,986/);
assert.equal(html.split('<script>')[1].split('</script>')[0].replace(/\r\n/g,'\n'),
 code);
console.log('Passed all 218 profiles, access views and briefs, all 62 county paths, watchlist, tray, comparison filters, financial checks and Bronx reconciliation.');
async function verifyReleaseTables(){
 const load=async(tab,key)=>{
   go(tab);click('lab:'+key);
   const deadline=Date.now()+30000;
   while(render().includes('Checking records')&&Date.now()<deadline)await new Promise(r=>setTimeout(r,15));
   const page=render();
   const issue=page.match(/Unable to verify.[^<]+|Checking records.|\bNaN\b|\bundefined\b|\bInfinity\b/);
   if(issue)throw Error(tab+' '+issue[0]);
   return page;
 };
 const costs=await load('costs','costs2021');
 assert.ok(costs.includes('14,947')||costs.includes('14,946.67'),'SBH 2021 cost missing');
 const prices=await load('prices','priceAetna PPO | Medicare Advantage');
 assert.ok(prices.includes('25,704.91')&&prices.includes('25,200.89'),'Expected two negotiated rates');
 const timeline=await load('timeline','timeline2026');
 assert.ok(timeline.includes('2026'));
 go('reports');click('export');
 const workbook=Buffer.from(await captured.arrayBuffer());
 assert.equal(workbook.readUInt32LE(),0x04034b50);
 if(process.argv[4])fs.writeFileSync(process.argv[4],workbook,{flag:'wx'});
 console.log('Verified case costs, negotiated prices, timeline and Excel export against the December release.');
}
// Isolated synthetic flows exercise interaction and export paths only. These are not release observations.
async function exerciseMarkets(){
 const sample=JSON.parse(source);
 el('style').textContent=html.match(/<style>(.*?)<\/style>/s)[1];
 document.querySelector=q=>q==='style'?el('style'):null;
 const parts={};
 for(const [y,all,medicaid,medicare,commercial] of [
     ['2023',2125754,648713,867570,506508],['2024',2196737,635606,929267,521992]]){
   const total=all-medicaid-medicare-commercial;
   const row=(p,label,n)=>({permanent_facility_id:p,payment_typology_1:label,n,[y==='2024'?'zip_code':'zip_code_3_digits']:'104'});
   const records=[];
   const n=y==='2023'?100:120;
   const site=(value)=>[value+170,[50,0,value,60,60],[],[true,true,true,true,true]];
   sample.mix[y]={1176:site(n),1169:site(150)};
   for(const [label,count,first,second] of [['Medicaid',medicaid,n,150],['Medicare',medicare,60,60],
       ['Private Health Insurance',commercial,50,50],['Self-Pay',total,60,60]]){
     records.push(row('1176',label,first),row('1169',label,second),row('999999',label,count-first-second));
   }
   parts[sample.sparcsSources[y].split('/').pop()]=records;
 }
 el('records').textContent=JSON.stringify(sample);
 let calls=0;
 const fetch=async url=>{
   const u=new URL(url);calls++;
   assert.equal(u.hostname,'health.data.ny.gov');assert.equal(u.searchParams.has('$where'),false);
   assert.ok(u.searchParams.get('$group').includes('payment_typology_1'));
   return Response.json(parts[u.pathname.split('/').pop().split('.')[0]]);
 };
 location.hash='#markets/1176?zip=104&payer=Medicaid&year=2024&base=2023&view=change&peer=1169';
 require('node:vm').runInNewContext(code,{document,window,location,localStorage,URLSearchParams,TextEncoder,TextDecoder,Blob,module:{},console,
   AbortSignal,URL:mockURL,fetch,setTimeout(){}});
 assert.equal(calls,0);
 click('mpair');await new Promise(r=>setImmediate(r));assert.equal(calls,2);
 assert.ok(render().includes('Stays rose by 20.'),'Market shift missing');
 click('mview:areas');assert.match(render(),/Which areas drove the change/);
 assert.match(render(),/0\.02%/);assert.doesNotMatch(render(),/originSpark/);
 assert.match(render(),/Matched coverage/);assert.match(render(),/1 paired ZIP/);
 click('mzip:104');assert.match(render(),/Stays rose by 20/);
 click('mexport');assert.ok(Buffer.from(await captured.arrayBuffer()).includes('Service area'));
 click('mflow');assert.match(render(),/Destinations from 104/);
 click('mview:dual');assert.ok(render().includes('Shared service areas'));
 click('mswap');assert.ok(render().includes('1169 stays'));click('mswap');
 click('mexport');
 const buf=Buffer.from(await captured.arrayBuffer());
 assert.equal(buf.readUInt32LE(0),0x04034b50);
 assert.ok(buf.includes('Comparison')&&buf.includes('Share effect')&&buf.includes('Medicaid'));
 if(process.argv[5])fs.writeFileSync(process.argv[5]+'.xlsx',buf,{flag:'wx'});
 click('mview:flows');change('mDirection','from');assert.ok(render().includes('Origins for'));
 click('mview:brief');assert.ok(render().includes('Market brief'));
 click('msave');
 const page=await captured.text();
 assert.ok(page.includes('Market brief')&&page.includes('Stays rose by 20.')&&page.includes('Open this analysis'));
 assert.ok(!/<script|<button|data-do=|NaN|undefined|Infinity/.test(page));
 if(process.argv[5])fs.writeFileSync(process.argv[5]+'.html',page,{flag:'wx'});
 assert.equal(calls,2);
 console.log('Passed synthetic market workflow including two exports and no automatic requests.');
}
(async()=>{if(root)await verifyReleaseTables();await exerciseMarkets()})().catch(e=>{console.error(e);process.exitCode=1});
