/* Compare the state record on every staged Atlas profile with the published HFIS registry. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {open,plain}=require('./atlas_page.cjs');
const site=path.resolve(process.argv[2]);
const read=name=>JSON.parse(fs.readFileSync(path.join(site,'data/hospitals',name),'utf8'));

const text=cell=>plain(cell.replace(/<small>/g,'|').replace(/<br>/g,'; ').replace(/<[^>]+>/g,''));
// Body rows of the first table after a heading, as text with small print separated by a bar.
function table(html,heading){
  const start=html.indexOf(heading);
  assert.notEqual(start,-1,'Missing '+heading);
  const body=html.slice(start,html.indexOf('</table>',start)).split('<tbody>')[1];
  return [...body.matchAll(/<tr>(.*?)<\/tr>/gs)].map(r=>[...r[1].matchAll(/<td>(.*?)<\/td>/gs)].map(c=>text(c[1])));
}

(async()=>{
  const registry=read('registry.json'),services=read('certification.json').sites,page=await open(site);
  const all=Object.fromEntries(registry.sites.map(s=>[s.fac_id,s]));
  const hospitals=registry.sites.filter(s=>s.type_group==='hospital');
  assert.equal(hospitals.length,218);
  const effective=r=>r.effective_date+(r.effective_date_note==='conversion_default'?'|System conversion date. The true date is not available.':'');
  let bedRows=0,serviceRows=0;
  for(const s of hospitals){
    const at='PFI '+s.fac_id;
    page.open('#profile/'+s.fac_id);
    const html=page.main.innerHTML;
    assert.ok(html.includes('Hospital profile · '+at+'<'),at);
    // The heading carries the name and address.
    assert.ok(plain(html).includes(s.name)&&plain(html).includes([s.address1,s.city,s.zip5].join(' · ')),at+' name or address');
    const own=html.slice(html.indexOf('<h2>State record</h2>'),html.indexOf('<h2>Certified beds and services</h2>'));
    const record=Object.fromEntries([...own.matchAll(/<dt>(.*?)<\/dt><dd>(.*?)<\/dd>/gs)].map(m=>[text(m[1]),text(m[2])]));
    const named=ids=>ids.map(i=>all[i].name).sort();
    assert.match(own,/General rows updated \d{4}-\d\d-\d\d;[^<]*<\/p><\/section>/,at+' source');
    assert.equal(record.Type,s.type,at);
    assert.equal(record.Ownership,s.ownership,at);
    assert.equal(record.Operator,s.operators.map(o=>o.name).join(', ')||'None listed',at);
    assert.equal(record['Co-operator'],s.cooperators.join(', ')||'None listed',at);
    assert.equal(record['Operating certificate'],s.operating_certificate||'None listed',at);
    assert.equal(record.Opened,s.open_date==='1901-01-01'?'Unknown|HFIS lists the placeholder 01/01/1901.':s.open_date,at);
    assert.equal(record.Phone.replace(/-(?=\d)/g,''),s.phone||'None listed',at);
    assert.equal(record['Main site'],s.main_site_fac_id?all[s.main_site_fac_id].name:'This is a main site',at);
    assert.deepEqual((record['Hospitals listed under it']||'').split('; ').filter(Boolean).sort(),named(s.linked_divisions),at);
    assert.equal(record['Extension sites listed under it'],String(s.linked_extensions.length),at);

    const from=html.slice(html.indexOf('<h2>Certified beds and services</h2>')),split=from.indexOf('<details>');
    if(s.certified_beds.length){
      const beds=table(from.slice(0,split),'Certified beds are');
      assert.deepEqual(beds,s.certified_beds.map(b=>[b.category,b.beds.toLocaleString('en-US'),effective(b)]),at+' beds');
      bedRows+=beds.length;
    }else assert.ok(from.slice(0,split).includes('HFIS lists no certified bed categories for this site.'),at);
    const listed=services[s.fac_id].filter(r=>r.attribute_type==='Service');
    assert.equal(listed.length,s.listed_services,at);
    assert.deepEqual(table(from.slice(split),'<details>'),listed.map(r=>[r.attribute_value+(r.sub_type?'|'+r.sub_type:''),effective(r)]),at+' services');
    serviceRows+=listed.length;
    assert.match(from,/Certification \(2g9y-7kqm\) rows updated \d{4}-\d\d-\d\d; retrieved \d{4}-\d\d-\d\d/,at+' source');
  }
  console.log(`218 profiles match HFIS: identity, ${bedRows} bed records and ${serviceRows} services.`);
})().catch(err=>{console.error(err.message);process.exitCode=1});
