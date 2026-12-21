/* Village Vibes editable PDF: one US Letter page per map, with embedded CSV
   files and an exact JSON backup. No external service or PDF library needed. */
(function(){
'use strict';
const utf8=new TextEncoder(), LIMIT=100*1024*1024, DATA_LIMIT=16*1024*1024;
const bytes=s=>utf8.encode(s), safeName=(s)=>String(s||'Map').replace(/[^a-zA-Z0-9 _.-]/g,'_').replace(/^\.+/,'').slice(0,100)||'Map';
function b64(arr){let s='';for(let i=0;i<arr.length;i+=16384)s+=String.fromCharCode(...arr.subarray(i,i+16384));return btoa(s)}
function unb64(s){return Uint8Array.from(atob(s),c=>c.charCodeAt(0))}
const MARK='%VV-MAP-DATA-V1 ';
function pdfWriter(){
 const objects=[null], reserve=()=>{objects.push(null);return objects.length-1}, put=(id,...parts)=>{objects[id]=parts.map(p=>typeof p==='string'?bytes(p):p)}, obj=(...parts)=>{let id=reserve();put(id,...parts);return id}, stream=(dict,data)=>obj('<< '+dict+' /Length '+data.length+' >>\nstream\n',data,'\nendstream');
 function finish(catalog,payload){const parts=[bytes('%PDF-1.7\n%'),new Uint8Array([226,227,207,211]),bytes('\n')];let offset=parts.reduce((n,p)=>n+p.length,0),offs=[0];const push=p=>{let a=typeof p==='string'?bytes(p):p;parts.push(a);offset+=a.length};for(let i=1;i<objects.length;i++){if(!objects[i])throw Error('Incomplete PDF');offs.push(offset);push(i+' 0 obj\n');for(const p of objects[i])push(p);push('\nendobj\n')} // wrapped comment lines; invisible, portable and checked on import
 for(let i=0;i<payload.length;i+=4096)push(MARK+payload.slice(i,i+4096)+'\n');
 const xref=offset;push('xref\n0 '+objects.length+'\n0000000000 65535 f \n');for(let i=1;i<offs.length;i++)push(String(offs[i]).padStart(10,'0')+' 00000 n \n');push('trailer\n<< /Size '+objects.length+' /Root '+catalog+' 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');if(offset>LIMIT)throw Error('PDF is too large; download fewer maps at a time.');return new Blob(parts,{type:'application/pdf'});}
 return {reserve,put,obj,stream,finish};
}
function attachment(w,name,data,mime){const f=w.stream('/Type /EmbeddedFile /Subtype /'+mime+' /Params << /Size '+data.length+' >>',data),literal='('+safeName(name)+')';const spec=w.obj('<< /Type /Filespec /F '+literal+' /UF '+literal+' /EF << /F '+f+' 0 R /UF '+f+' 0 R >> /AFRelationship /Data >>');return {name:literal,spec}}
function image(src){return new Promise((resolve,reject)=>{const el=new Image();el.onload=()=>resolve(el);el.onerror=()=>reject(Error('Could not render the map.'));el.src=src})}
function fitText(ctx,text,max,size,weight='normal'){let n=size;ctx.font=weight+' '+n+'px Arial, sans-serif';while(n>7&&ctx.measureText(text).width>max){n-=.5;ctx.font=weight+' '+n+'px Arial, sans-serif'}return n}
async function pageImage(map,thumbnail){
 const canvas=document.createElement('canvas'),scale=3;canvas.width=612*scale;canvas.height=792*scale;let ctx=canvas.getContext('2d');ctx.scale(scale,scale);ctx.fillStyle='#fff';ctx.fillRect(0,0,612,792);ctx.fillStyle='#111';ctx.textAlign='center';ctx.textBaseline='middle';
 const margin=26,width=612-2*margin,n=map.rosterCount,rows=Math.ceil(n/2),rowHeight=rows<=6?.50:rows<=9?.44:rows<=13?.33:.24,rh=n?Math.max(1.1,rows*rowHeight+.2)*72:0;
 fitText(ctx,map.title,width,21,'500');ctx.fillText(map.title,306,45,width);const top=65,rosterY=792-margin-rh,mapBottom=n?rosterY-10:792-margin;
 // Render precisely the same floor plan sprite artwork as the dashboard thumbnail.
 const art=decodeURIComponent(thumbnail(map).split(',').slice(1).join(',')).replace('width="800" height="600"','width="'+Math.round((map.w+1.1)*90)+'" height="'+Math.round((map.h+1.1)*90)+'"');
 const img=await image('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(art));
 const maxH=mapBottom-top,k=Math.min(width/img.width,maxH/img.height),dw=img.width*k,dh=img.height*k;
 ctx.drawImage(img,margin+(width-dw)/2,top+(maxH-dh)/2,dw,dh);
 if(n){ctx.strokeStyle='#111';ctx.lineWidth=1.2;ctx.strokeRect(margin,rosterY,width,rh);ctx.textAlign='left';const pad=10,colW=(width-pad*2)/2,step=(rh-12)/rows;for(let i=0;i<n;i++){const column=Math.floor(i/rows),j=i%rows,x=margin+pad+column*colW,y=rosterY+6+(j+.5)*step;const name=(i+1)+'.  '+(map.rosterNames[i]||'');fitText(ctx,name,colW-8,rows<=9?15:rows<=13?13:10);ctx.fillText(name,x,y,colW-8)}}
 const jpeg=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Could not encode page.')),'image/jpeg',.94));return {data:new Uint8Array(await jpeg.arrayBuffer()),width:canvas.width,height:canvas.height};
}
async function build(maps,thumbnail,csv){
 if(!Array.isArray(maps)||!maps.length)throw Error('Choose at least one map.');if(maps.length>100)throw Error('Download at most 100 maps at a time.');
 const data=bytes(JSON.stringify({format:'VillageVibesMapPDF',version:1,maps}));if(data.length>DATA_LIMIT)throw Error('Map data is too large; download fewer maps at a time.');
 const w=pdfWriter(),root=w.reserve(),pages=w.reserve(),pageIds=[],files=[];
 for(let i=0;i<maps.length;i++){const m=maps[i],jpg=await pageImage(m,thumbnail),imageId=w.stream('/Type /XObject /Subtype /Image /Width '+jpg.width+' /Height '+jpg.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode',jpg.data),content=w.stream('',bytes('q\n612 0 0 792 0 0 cm\n/Im0 Do\nQ\n'));pageIds.push(w.obj('<< /Type /Page /Parent '+pages+' 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Im0 '+imageId+' 0 R >> >> /Contents '+content+' 0 R >>'));files.push(attachment(w,String(i+1).padStart(3,'0')+'-'+safeName(m.title)+'.csv',bytes(csv(m)),'text#2Fcsv'));}
 files.push(attachment(w,'Village-Vibes-Editable-Maps.json',data,'application#2Fjson'));files.sort((a,b)=>a.name.localeCompare(b.name,'en',{sensitivity:'variant'}));w.put(pages,'<< /Type /Pages /Kids ['+pageIds.map(id=>id+' 0 R').join(' ')+'] /Count '+pageIds.length+' >>');w.put(root,'<< /Type /Catalog /Pages '+pages+' 0 R /Names << /EmbeddedFiles << /Names ['+files.map(f=>f.name+' '+f.spec+' 0 R').join(' ')+'] >> >> /AF ['+files.map(f=>f.spec+' 0 R').join(' ')+'] >>');return w.finish(root,b64(data));
}
async function read(file){
 if(file.size>LIMIT)throw Error('PDF is too large.');const raw=new TextDecoder('latin1').decode(await file.arrayBuffer());if(!raw.startsWith('%PDF-'))throw Error('Not a PDF file.');const chunks=[...raw.matchAll(/^%VV-MAP-DATA-V1 ([A-Za-z0-9+/=]{1,4096})\r?$/gm)].map(x=>x[1]);if(!chunks.length)throw Error('This PDF has no editable Village Vibes map data. Use Download PDF (not Print to PDF).');const encoded=chunks.join('');if(encoded.length>DATA_LIMIT*1.34)throw Error('Embedded map data is too large.');let payload;try{payload=JSON.parse(new TextDecoder().decode(unb64(encoded)))}catch{throw Error('Embedded map data is damaged.')}if(payload.format!=='VillageVibesMapPDF'||payload.version!==1||!Array.isArray(payload.maps)||!payload.maps.length||payload.maps.length>100)throw Error('Unsupported map PDF.');return payload.maps;
}
window.VVMapPDF={build,read,safeName};
})();
