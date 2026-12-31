'use strict';
// Standalone OOXML export. The ZIP structure follows web/atlas-exports.js.
// Text is escaped for XML. Workbook strings are always literal inline cells.
(function(){
const xml=s=>String(s??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const ns='http://schemas.openxmlformats.org/',rel=ns+'officeDocument/2006/relationships';
const mime='application/vnd.openxmlformats-officedocument.';
const types={xlsx:mime+'spreadsheetml.sheet',pptx:mime+'presentationml.presentation'};
const relationships=links=>`<Relationships xmlns="${ns}package/2006/relationships">`+links.map(([type,to],i)=>
  `<Relationship Id="rId${i+1}" Type="${rel}/${type}" Target="${xml(to)}"/>`).join('')+'</Relationships>';
const contentTypes=entries=>`<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>`+
  entries.map(([k,v])=>`<Override PartName="/${k}.xml" ContentType="${mime}${v}+xml"/>`).join('')+'</Types>';

function zip(files,type){
  const enc=new TextEncoder(),parts=[],catalog=[];
  const lut=Array.from({length:256},(_,x)=>{
    for(let i=0;i<8;i++)x=(x&1)?0xedb88320^(x>>>1):x>>>1;
    return x>>>0;
  });
  let offset=0;
  for(const [path,body] of Object.entries(files)){
    const name=enc.encode(path),data=enc.encode(body);
    let crc=-1;
    for(const b of data)crc=(crc>>>8)^lut[(crc^b)&255];
    const local=new Uint8Array(30),l=new DataView(local.buffer);
    l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(12,33,true);
    l.setUint32(14,~crc,true);l.setUint32(18,data.length,true);l.setUint32(22,data.length,true);
    l.setUint16(26,name.length,true);
    const central=new Uint8Array(46),c=new DataView(central.buffer);
    c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);central.set(local.subarray(4),6);
    c.setUint32(42,offset,true);
    parts.push(local,name,data);catalog.push(central,name);offset+=local.length+name.length+data.length;
  }
  const end=new Uint8Array(22),v=new DataView(end.buffer);
  v.setUint32(0,0x06054b50,true);v.setUint16(8,catalog.length/2,true);v.setUint16(10,catalog.length/2,true);
  v.setUint32(12,catalog.reduce((s,b)=>s+b.length,0),true);v.setUint32(16,offset,true);
  return new Blob([...parts,...catalog,end],{type});
}

function xlsx(sheets){
  const x=ns+'spreadsheetml/2006/main',names=Object.keys(sheets);
  const files={
    '_rels/.rels':relationships([['officeDocument','xl/workbook.xml']]),
    '[Content_Types].xml':contentTypes([['xl/workbook','spreadsheetml.sheet.main'],['xl/styles','spreadsheetml.styles'],
      ...names.map((_,i)=>['xl/worksheets/sheet'+(i+1),'spreadsheetml.worksheet'])]),
    'xl/_rels/workbook.xml.rels':relationships([...names.map((_,i)=>['worksheet','worksheets/sheet'+(i+1)+'.xml']),['styles','styles.xml']]),
    'xl/workbook.xml':`<workbook xmlns="${x}" xmlns:r="${rel}"><sheets>${names.map((n,i)=>`<sheet name="${xml(n)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`,
    'xl/styles.xml':`<styleSheet xmlns="${x}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts>
      <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF103345"/><bgColor indexed="64"/></patternFill></fill></fills>
      <borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
      <cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
      <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
      ${[3,4,10].map(n=>`<xf numFmtId="${n}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`).join('')}
      <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf></cellXfs>
      <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
  };
  const col=i=>String.fromCharCode(65+i); // Each brief table has at most 12 columns.
  names.forEach((name,i)=>{
    const {rows,percents=[],counts=[]}=sheets[name];
    const widths=rows[0].map((_,k)=>Math.max(15,Math.min(78,...rows.map(r=>String(r[k]??'').length+5))));
    const body=rows.map((r,j)=>{
      const height=j?Math.max(18,...r.map((v,k)=>typeof v==='string'&&v.length>widths[k]?18*Math.ceil(v.length/(widths[k]*.85)):18)):26;
      return `<row r="${j+1}" ht="${Math.min(height,400)}" customHeight="1">`+r.map((v,k)=>{
        if(v==null)return '';
        const ref=col(k)+(j+1);
        if(Number.isFinite(v))return `<c r="${ref}" s="${percents.includes(k)?4:counts.includes(k)?2:0}"><v>${v}</v></c>`;
        return `<c r="${ref}" s="${j?5:1}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
      }).join('')+'</row>';
    }).join('');
    files['xl/worksheets/sheet'+(i+1)+'.xml']=`<worksheet xmlns="${x}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>`+
      widths.map((w,k)=>`<col min="${k+1}" max="${k+1}" width="${w}" customWidth="1"/>`).join('')+
      `</cols><sheetData>${body}</sheetData><autoFilter ref="A1:${col(widths.length-1)}${rows.length}"/></worksheet>`;
  });
  return zip(files,types.xlsx);
}

// Native editable shapes on 16:9 slides. Coordinates in points, converted to EMUs.
const attrs=`xmlns:p="${ns}presentationml/2006/main" xmlns:a="${ns}drawingml/2006/main" xmlns:r="${rel}"`;
const color=hex=>`<a:solidFill><a:srgbClr val="${hex}"/></a:solidFill>`;
const px=n=>Math.round(n*12700);
const palette=['103345','FFFFFF','294857','EFF5F4','006A62','9AE7D0','285783','AD522F','73579F','A7BDC0','0B5E9F','724780'];
function theme(){
  const scheme=['dk1','lt1','dk2','lt2','accent1','accent2','accent3','accent4','accent5','accent6','hlink','folHlink'];
  const font=k=>`<a:${k}Font><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:${k}Font>`;
  const fill='<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  return `<a:theme xmlns:a="${ns}drawingml/2006/main" name="Inside New York Hospitals"><a:themeElements><a:clrScheme name="Inside New York Hospitals">`+
    scheme.map((s,i)=>`<a:${s}><a:srgbClr val="${palette[i]}"/></a:${s}>`).join('')+
    `</a:clrScheme><a:fontScheme name="Inside New York Hospitals">${font('major')}${font('minor')}</a:fontScheme>
    <a:fmtScheme name="Inside New York Hospitals"><a:fillStyleLst>${fill.repeat(3)}</a:fillStyleLst>
    <a:lnStyleLst>${[12700,25400,38100].map(w=>`<a:ln w="${w}">${fill}<a:prstDash val="solid"/></a:ln>`).join('')}</a:lnStyleLst>
    <a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst>
    <a:bgFillStyleLst>${fill.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
}
function tree(shapes=''){
  return `<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
  <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${shapes}</p:spTree></p:cSld>`;
}
function slide(boxes){
  const shapes=boxes.map(({x,y,w,h,text,size=14,bold=false,ink='103345',bg,align='l',name},i)=>{
    const lines=text==null?'':String(text).split('\n').map(t=>
      `<a:p><a:pPr algn="${align}"/><a:r><a:rPr lang="en-US" sz="${Math.round(size*100)}" b="${bold?1:0}">${color(ink)}<a:latin typeface="Calibri"/></a:rPr><a:t>${xml(t)}</a:t></a:r></a:p>`).join('');
    return `<p:sp><p:nvSpPr><p:cNvPr id="${i+2}" name="${xml(name||'Element '+(i+1))}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
      <p:spPr><a:xfrm><a:off x="${px(x)}" y="${px(y)}"/><a:ext cx="${px(w)}" cy="${px(h)}"/></a:xfrm>
      <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${bg?color(bg):'<a:noFill/>'}<a:ln><a:noFill/></a:ln></p:spPr>
      ${lines?`<p:txBody><a:bodyPr lIns="0" rIns="0" tIns="0" bIns="0" anchor="ctr" wrap="square"><a:normAutofit/></a:bodyPr><a:lstStyle/>${lines}</p:txBody>`:''}</p:sp>`;
  }).join('');
  return `<p:sld ${attrs}>${tree(shapes)}<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
}
function pptx(slides){
  const files={
    '_rels/.rels':relationships([['officeDocument','ppt/presentation.xml']]),
    '[Content_Types].xml':contentTypes([['ppt/presentation','presentationml.presentation.main'],['ppt/theme/theme1','theme'],
      ['ppt/slideMasters/slideMaster1','presentationml.slideMaster'],['ppt/slideLayouts/slideLayout1','presentationml.slideLayout'],
      ...slides.map((_,i)=>['ppt/slides/slide'+(i+1),'presentationml.slide'])]),
    'ppt/presentation.xml':`<p:presentation ${attrs}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
      <p:sldIdLst>${slides.map((_,i)=>`<p:sldId id="${256+i}" r:id="rId${i+2}"/>`).join('')}</p:sldIdLst>
      <p:sldSz cx="${px(960)}" cy="${px(540)}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
    'ppt/_rels/presentation.xml.rels':relationships([['slideMaster','slideMasters/slideMaster1.xml'],...slides.map((_,i)=>['slide','slides/slide'+(i+1)+'.xml'])]),
    'ppt/theme/theme1.xml':theme(),
    'ppt/slideMasters/slideMaster1.xml':`<p:sldMaster ${attrs}>${tree()}
      <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
      <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`,
    'ppt/slideMasters/_rels/slideMaster1.xml.rels':relationships([['slideLayout','../slideLayouts/slideLayout1.xml'],['theme','../theme/theme1.xml']]),
    'ppt/slideLayouts/slideLayout1.xml':`<p:sldLayout ${attrs} type="blank" preserve="1">${tree()}<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`,
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels':relationships([['slideMaster','../slideMasters/slideMaster1.xml']])
  };
  slides.forEach((boxes,i)=>{
    files['ppt/slides/slide'+(i+1)+'.xml']=slide(boxes);
    files['ppt/slides/_rels/slide'+(i+1)+'.xml.rels']=relationships([['slideLayout','../slideLayouts/slideLayout1.xml']]);
  });
  return zip(files,types.pptx);
}
const api={xlsx,pptx,types};
if(typeof module!=='undefined')module.exports=api;
else globalThis.AtlasBriefFiles=api;
})();
