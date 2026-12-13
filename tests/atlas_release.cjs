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
global.document={getElementById:el,querySelectorAll:()=>[],addEventListener:(k,v)=>events[k]=v};
global.window={addEventListener:(k,v)=>events[k]=v,scrollTo(){}};
global.location={protocol:'file:',hash:''};
global.localStorage={getItem:k=>stores[k],setItem:(k,v)=>stores[k]=v};
const app=require('../web/atlas.js');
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
const matched=app.changes(bronx,d.mix,'2023','2024',d.groups.indexOf('Medicaid'));
assert.equal(matched.length,10);assert.equal(matched[0].id,'1176');assert.equal(matched[0].delta,-1428);
assert.equal(matched.reduce((a,r)=>a+r.delta,0),-1447);
assert.equal(matched.reduce((a,r)=>a+r.all,0),4838);
go('explore');click('bronx');assert.match(render(),/82,534/);assert.match(render(),/81,087/);
location.hash='#explore?county=all&payer=all&from=2023&to=2024';events.hashchange();
assert.match(render(),/92,710/);assert.match(render(),/73,545/);
location.hash='#explore?county=Bronx&payer=Medicaid&from=2023&to=2024';events.hashchange();
assert.match(render(),/82,534/);assert.match(render(),/81,087/);
for(const key of ['profile','systems','compare','funding','map','markets','reports','data'])go(key);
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
 fs.readFileSync(require.resolve('../web/atlas.js'),'utf8').replace(/\r\n/g,'\n'));
console.log('Passed all 218 profiles, access views and briefs, all 62 county paths, watchlist, tray, comparison filters, financial checks and Bronx reconciliation.');
