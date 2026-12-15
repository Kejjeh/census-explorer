'use strict';
// Minimal uncompressed ZIP writer for standards-based, macro-free Excel files.
function atlasWorkbook(sheets){
 const utf=new TextEncoder(),parts=[],directory=[];
 let offset=0;
 const crcTable=Array.from({length:256},(_,v)=>{
   for(let i=0;i<8;i++)v=(v&1)?0xedb88320^(v>>>1):(v>>>1);return v>>>0;
 });
 function file(path,body){
   const a=utf.encode(body),b=utf.encode(path);
   let crc=-1;
   for(const v of a)crc=(crc>>>8)^crcTable[(crc^v)&255];
   const local=new Uint8Array(30),view=new DataView(local.buffer);
   view.setUint32(0,0x04034b50,true);view.setUint16(4,20,true);view.setUint16(12,33,true);
   view.setUint32(14,~crc,true);view.setUint32(18,a.length,true);view.setUint32(22,a.length,true);
   view.setUint16(26,b.length,true);
   const central=new Uint8Array(46),entry=new DataView(central.buffer);
   entry.setUint32(0,0x02014b50,true);entry.setUint16(4,20,true);central.set(local.subarray(4),6);
   entry.setUint32(42,offset,true);
   parts.push(local,b,a);directory.push(central,b);offset+=30+b.length+a.length;
 }
 const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rels='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 const type='application/vnd.openxmlformats-officedocument.spreadsheetml.';
 const relations=entries=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+entries.map(([t,path],i)=>`<Relationship Id="rId${i+1}" Type="${rels}/${t}" Target="${path}"/>`).join('')+'</Relationships>';
 const keys=Object.keys(sheets);
 file('_rels/.rels',relations([['officeDocument','xl/workbook.xml']]));
 file('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+
   [['workbook','sheet.main'],['styles','styles'],...keys.map((k,i)=>['worksheets/sheet'+(i+1),'worksheet'])].map(([path,t])=>`<Override PartName="/xl/${path}.xml" ContentType="${type}${t}+xml"/>`).join('')+'</Types>');
 file('xl/workbook.xml',`<workbook xmlns="${main}" xmlns:r="${rels}"><sheets>`+keys.map((name,i)=>`<sheet name="${esc(name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')+'</sheets></workbook>');
 file('xl/_rels/workbook.xml.rels',relations([...keys.map((_,i)=>['worksheet','worksheets/sheet'+(i+1)+'.xml']),['styles','styles.xml']]));
 file('xl/styles.xml',`<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF123B4E"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
 function col(i){return i<26?String.fromCharCode(65+i):col(Math.floor(i/26)-1)+col(i%26)}
 keys.forEach((name,i)=>{
   const rows=sheets[name],widths=rows[0].map((_,j)=>Math.max(14,Math.min(54,...rows.slice(0,250).map(r=>String(r[j]??'').length+4))));
   const data=rows.map((r,j)=>`<row r="${j+1}"${j?'':' ht="23" customHeight="1"'}>`+r.map((v,k)=>{
     if(v==null)return '';
     const key=col(k)+(j+1);
     if(typeof v==='number'&&Number.isFinite(v))return `<c r="${key}" s="${Number.isInteger(v)?0:2}"><v>${v}</v></c>`;
     return `<c r="${key}" t="inlineStr" s="${j?0:1}"><is><t xml:space="preserve">${esc(String(v).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,''))}</t></is></c>`;
   }).join('')+'</row>').join('');
   file('xl/worksheets/sheet'+(i+1)+'.xml',`<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>`+widths.map((w,j)=>`<col min="${j+1}" max="${j+1}" width="${w}" customWidth="1"/>`).join('')+'</cols><sheetData>'+data+`</sheetData><autoFilter ref="A1:${col(widths.length-1)}${rows.length}"/></worksheet>`);
 });
 const end=new Uint8Array(22),view=new DataView(end.buffer);
 view.setUint32(0,0x06054b50,true);view.setUint16(8,directory.length/2,true);view.setUint16(10,directory.length/2,true);
 view.setUint32(12,directory.reduce((a,b)=>a+b.length,0),true);view.setUint32(16,offset,true);
 return new Blob([...parts,...directory,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
