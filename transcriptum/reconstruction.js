/* TRANSCRIPTUM · motor de segmentación y cotejo v2
   Conserva el DOCX maestro. Persiste páginas PDF para reanudar. No corrige texto sin evidencia.
*/
(()=>{"use strict";
const $=id=>document.getElementById(id),run=$("run"),dl=$("download"),rep=$("report");
if(!run||!dl||!rep)return;
const W="http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const DB="transcriptum-vault",STORE="documents",CACHE_PREFIX="recon-v2-page:";
const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es").replace(/[‐‑‒–—]/g,"-").replace(/\s+/g," ").trim();
const words=s=>norm(s).match(/[\p{L}\p{M}\p{N}]+(?:[-’'][\p{L}\p{M}\p{N}]+)*/gu)||[];
const esc=s=>String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const status=s=>{$("status").textContent=s};
function progress(p,label,detail){const n=Math.max(0,Math.min(100,Math.round(p)));updateProgressMeta(n);const fill=$("progressFill"),pct=$("progressPercent"),track=$("progressTrack"),lab=$("progressLabel"),det=$("progressDetail");if(fill)fill.style.width=n+"%";if(pct)pct.textContent=n+"%";if(track)track.setAttribute("aria-valuenow",String(n));if(lab&&label)lab.textContent=label;if(det&&detail!==undefined)det.textContent=detail;}
let result=null,startedAt=0,lastProgress=0,lastProgressAt=0,progressRate=0,activePdfBytes=0;
function formatBytes(bytes){if(!Number.isFinite(bytes)||bytes<=0)return "—";const units=["B","KB","MB","GB"];let n=bytes,i=0;while(n>=1024&&i<units.length-1){n/=1024;i++}return n.toFixed(i===0?0:2)+" "+units[i]}
function formatDuration(seconds){if(!Number.isFinite(seconds)||seconds<0)return "—";seconds=Math.round(seconds);const h=Math.floor(seconds/3600),m=Math.floor(seconds%3600/60),s=seconds%60;return h?String(h).padStart(2,"0")+":"+String(m).padStart(2,"0")+":"+String(s).padStart(2,"0"):String(m).padStart(2,"0")+":"+String(s).padStart(2,"0")}
function updateProgressMeta(p){
 const pdfSize=pdfFile?.size||0,wordSize=docFile?.size||0,total=pdfSize+wordSize,workPdfSize=activePdfBytes||pdfSize,workTotal=workPdfSize+wordSize,elapsed=startedAt?((Date.now()-startedAt)/1000):0;
 const set=(id,value)=>{const el=$(id);if(el)el.textContent=value};
 set("progressPdfSize",formatBytes(pdfSize));set("progressWordSize",formatBytes(wordSize));set("progressTotalSize",formatBytes(total));set("progressElapsed",formatDuration(elapsed));
 // Estimación del volumen examinado: Word al inicio y PDF según páginas recorridas.
 const pdfFraction=p<=5?0:p>=92?1:Math.max(0,Math.min(1,(p-5)/87));
 const done=Math.min(workTotal,(p>=3?wordSize:0)+workPdfSize*pdfFraction),left=Math.max(0,workTotal-done);
 set("progressDataDone",formatBytes(done));set("progressDataLeft",p>=100?"0 B":formatBytes(left));
 if(p>=100){set("progressEta","Completado");set("progressRate","100%");set("progressSpeed","—");return}
 if(p>lastProgress&&lastProgressAt&&elapsed>0){const dt=(Date.now()-lastProgressAt)/1000,rate=(p-lastProgress)/Math.max(dt,.1);if(rate>0&&rate<20)progressRate=progressRate?progressRate*.7+rate*.3:rate}
 if(p>lastProgress){lastProgress=p;lastProgressAt=Date.now()}
 const speed=elapsed>0?done/elapsed:0;
 set("progressSpeed",speed>0?formatBytes(speed)+"/s":"Calculando…");
 set("progressRate",progressRate>0?(progressRate*60).toFixed(1)+" puntos/min":"Calculando…");
 const etaBytes=speed>0?left/speed:NaN,etaProgress=progressRate>0?(100-p)/progressRate:NaN;
 set("progressEta",Number.isFinite(etaBytes)?formatDuration(etaBytes):Number.isFinite(etaProgress)&&p>=8?formatDuration(etaProgress):"Calculando…");
}
function db(){return new Promise((ok,no)=>{const q=indexedDB.open(DB,1);q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)})}
async function get(key){const d=await db();return new Promise((ok,no)=>{const q=d.transaction(STORE).objectStore(STORE).get(key);q.onsuccess=()=>ok(q.result||null);q.onerror=()=>no(q.error)})}
async function put(key,value){const d=await db();return new Promise((ok,no)=>{const tx=d.transaction(STORE,"readwrite");tx.objectStore(STORE).put(value,key);tx.oncomplete=ok;tx.onerror=()=>no(tx.error)})}
function fingerprint(file){return norm(file.name)+"|"+file.size+"|"+(file.type||"application/pdf")}
function paragraphText(p){return [...p.getElementsByTagNameNS(W,"t")].map(x=>x.textContent).join("").replace(/\s+/g," ").trim()}
function isBold(r){const pr=r.getElementsByTagNameNS(W,"rPr")[0];if(!pr)return false;const b=pr.getElementsByTagNameNS(W,"b")[0]||pr.getElementsByTagNameNS(W,"bCs")[0];return !!b&&b.getAttributeNS(W,"val")!=="0"}
function parseDocx(xml){
 const d=new DOMParser().parseFromString(xml,"application/xml");if(d.querySelector("parsererror"))throw Error("El XML del Word no se pudo interpretar.");
 const ps=[...d.getElementsByTagNameNS(W,"body")[0].getElementsByTagNameNS(W,"p")];
 return ps.map((p,i)=>{const runs=[...p.getElementsByTagNameNS(W,"r")].map((r,j)=>({j,text:[...r.getElementsByTagNameNS(W,"t")].map(t=>t.textContent).join(""),bold:isBold(r)})).filter(r=>r.text.trim());
 const text=paragraphText(p),boldRuns=runs.filter(r=>r.bold&&r.text.trim()),first=runs.find(r=>r.text.trim()),heading=/^[A-ZÁÉÍÓÚÜÑ]$/.test(text);
 const lemma=(!heading&&first?.bold&&first.text.trim().length<=100)?first.text.trim().replace(/^[\s,;:.]+|[\s,;:.]+$/g,""):"";
 return {index:i+1,text,lemma,boldRuns,runs,heading};}).filter(p=>p.text);
}
function exactPages(lemma,index){const q=norm(lemma);if(!q||q.length<2)return[];const re=new RegExp("(^|[^\\p{L}\\p{N}])"+q.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"($|[^\\p{L}\\p{N}])","u");const found=[];for(const [page,text] of index)if(re.test(text))found.push(page);return found}
async function extractPages(file,fp,startPage,endPage){
 // Procesamiento por bloques: se guarda cada bloque y se libera OCR/PDF.js antes de continuar.
 // PDF.js recibe el documento por rangos desde el Blob: evita copiar los ~100 MB completos a RAM.
 const initialLength=Math.min(file.size,65536),initialData=new Uint8Array(await file.slice(0,initialLength).arrayBuffer());
 const transport=new pdfjsLib.PDFDataRangeTransport(file.size,initialData);
 transport.requestDataRange=(begin,end)=>{
  file.slice(begin,end).arrayBuffer().then(buffer=>transport.onDataRange(begin,new Uint8Array(buffer))).catch(error=>{
   console.error("TRANSCRIPTUM: error leyendo rango PDF",begin,end,error);
   transport.abort();
  });
 };
 const loadingTask=pdfjsLib.getDocument({range:transport,rangeChunkSize:65536,disableAutoFetch:true,disableStream:true});
 transport.transportReady();
 const pdf=await loadingTask.promise;
 const pdfTotal=pdf.numPages,total=Math.max(1,Math.min(pdfTotal,Number(endPage)||15)),start=Math.max(1,Math.min(total,Number(startPage)||1)),index=new Map();activePdfBytes=Math.ceil(file.size*(total/pdfTotal));updateProgressMeta(5);let worker=null,ocrPages=0,reused=0;
 const database=await db(),pending=[];let cachedPages=new Map();
 const loadCacheChunk=async(start,end)=>{
  cachedPages=new Map();
  await new Promise((resolve,reject)=>{
   const tx=database.transaction(STORE,"readonly"),store=tx.objectStore(STORE);
   for(let n=start;n<=end;n++){const q=store.get(CACHE_PREFIX+fp+":"+n);q.onsuccess=()=>{if(q.result)cachedPages.set(n,q.result.text||"")};q.onerror=()=>reject(q.error)}
   tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
  });
 };
 const flush=async()=>{
  if(!pending.length)return;
  const batch=pending.splice(0,pending.length);
  await new Promise((resolve,reject)=>{
   const tx=database.transaction(STORE,"readwrite"),store=tx.objectStore(STORE);
   for(const item of batch)store.put(item.value,item.key);
   tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
  });
 };
 try{
  for(let blockStart=1;blockStart<=total;blockStart+=10){
   const blockEnd=Math.min(total,blockStart+9);
   await loadCacheChunk(blockStart,blockEnd);
   for(let n=blockStart;n<=blockEnd;n++){
    let text=cachedPages.get(n)||"";
    if(cachedPages.has(n)){reused++}else{
     const page=await pdf.getPage(n);
     try{
      const tc=await page.getTextContent();
       text=tc.items.map(x=>x.str).join(" ").replace(/\s+/g," ").trim();
      if(text.length<60){
       if(!worker)worker=await Tesseract.createWorker($("lang").value,1,{logger:m=>{
        if(m.status==="recognizing text"){status("OCR de la página "+n+" de "+total+"…");progress(5+(n/total)*85,"Cotejo del PDF","Bloque "+blockStart+"–"+blockEnd+" · OCR página "+n+" · "+Math.round(m.progress*100)+"% de esta página.")}}
       });
       const baseVp=page.getViewport({scale:1}),requested=Number($("scale").value)||2,scale=Math.min(requested,900/Math.max(baseVp.width,baseVp.height)),vp=page.getViewport({scale}),canvas=document.createElement("canvas");
       canvas.width=Math.ceil(vp.width);canvas.height=Math.ceil(vp.height);
       try{
        await page.render({canvasContext:canvas.getContext("2d"),viewport:vp}).promise;
        text=(await worker.recognize(canvas)).data.text||"";
       }finally{canvas.width=canvas.height=1}
       ocrPages++;
      }
     }finally{page.cleanup()}
     pending.push({key:CACHE_PREFIX+fp+":"+n,value:{text,savedAt:Date.now()}});
    }
    index.set(n,norm(text));
    if(pending.length>=10)await flush();
   }
   await flush();
   cachedPages.clear();
   if(worker){await worker.terminate();worker=null}
   try{await pdf.cleanup()}catch(_){}
   const pct=5+(blockEnd/total)*85;
   status("Bloque guardado: páginas "+blockStart+"–"+blockEnd+" de "+total+".");
   progress(pct,"Cotejo del PDF","Bloque "+blockStart+"–"+blockEnd+" de "+total+" · "+reused+" recuperadas · "+ocrPages+" con OCR. Bloque guardado; memoria temporal liberada.");
   await new Promise(resolve=>setTimeout(resolve,120));
  }
 }finally{
  if(worker)try{await worker.terminate()}catch(_){}
  cachedPages.clear();
  try{await pdf.destroy()}catch(_){}
  database.close();
 }
 return {index,total,pdfTotal,ocrPages,reused};
}
function limitWordToPdfEnd(paras,lastPageText){
 const pdfTokens=words(lastPageText),records=[];
 for(let pi=0;pi<paras.length;pi++){
   const text=paras[pi].text,re=/[\p{L}\p{M}\p{N}]+(?:[-’'][\p{L}\p{M}\p{N}]+)*/gu;let m;
  while((m=re.exec(text)))records.push({word:norm(m[0]),pi,start:m.index,end:re.lastIndex});
 }
 if(!records.length)return {paragraphs:paras,cutoff:"no localizado"};
 const wordList=records.map(x=>x.word);
 let matchAt=-1,matchLength=0;
 for(let len=Math.min(10,pdfTokens.length);len>=1;len--){
  const suffix=pdfTokens.slice(-len);
  for(let i=wordList.length-len;i>=0;i--){
   let ok=true;for(let k=0;k<len;k++)if(wordList[i+k]!==suffix[k]){ok=false;break}
   if(ok){matchAt=i+len-1;matchLength=len;break}
  }
  if(matchAt>=0)break;
 }
 if(matchAt<0){
  for(let k=pdfTokens.length-1;k>=0&&matchAt<0;k--){
   if(pdfTokens[k].length<4)continue;
   for(let i=wordList.length-1;i>=0;i--)if(wordList[i]===pdfTokens[k]){matchAt=i;matchLength=1;break}
  }
 }
 if(matchAt<0)return {paragraphs:paras,cutoff:"no localizado; se conservó el Word completo"};
 const hit=records[matchAt],out=paras.slice(0,hit.pi+1).map(p=>({...p}));
 out[out.length-1].text=out[out.length-1].text.slice(0,hit.end).trimEnd();
 const trimRuns=(arr)=>{let remaining=out[out.length-1].text.length;return (arr||[]).map(r=>{if(remaining<=0)return null;const t=String(r.text||"");const piece=t.slice(0,remaining);remaining-=piece.length;return {...r,text:piece}}).filter(r=>r&&r.text.trim())};
 out[out.length-1].runs=trimRuns(out[out.length-1].runs);
 out[out.length-1].boldRuns=(out[out.length-1].runs||[]).filter(r=>r.bold);
 return {paragraphs:out,cutoff:"coincidencia de "+matchLength+" palabra(s): "+pdfTokens.slice(-matchLength).join(" ")};
}
function compareEntry(text,pages,index){
 const ts=[...new Set(words(text).filter(x=>x.length>=3))];if(!ts.length||!pages.length)return {page:null,coverage:0,missing:ts.slice(0,30)};
 let best={page:null,coverage:0,missing:ts};
 for(const page of pages){const joined=[page-1,page,page+1].filter(n=>index.has(n)).map(n=>index.get(n)).join(" ");const have=new Set(words(joined));const missing=ts.filter(t=>!have.has(t));const coverage=Math.round((ts.length-missing.length)/ts.length*100);if(coverage>best.coverage)best={page,coverage,missing:missing.slice(0,30)}}
 return best;
}
function segment(paras,pdf){
 const entries=[],unmarked=[],multi=[];
 for(const p of paras){
  if(p.heading)continue;
  if(p.lemma){const pages=exactPages(p.lemma,pdf.index),comparison=compareEntry(p.text,pages,pdf.index);entries.push({...p,pages,comparison,confidence:pages.length?"PDF-exact-lemma":"unverified"});}
  else if(p.text.length>25)unmarked.push(p);
  if(p.boldRuns.length>1){
   const candidates=p.boldRuns.slice(1).map(r=>({lemma:r.text.trim(),pages:exactPages(r.text.trim(),pdf.index)}));
   multi.push({index:p.index,text:p.text,candidates});
  }
 }
 return {entries,unmarked,multi,paragraphs:paras.length};
}
function xmlPara(t,b=false){return '<w:p><w:r>'+(b?'<w:rPr><w:b/></w:rPr>':'')+'<w:t xml:space="preserve">'+esc(t)+'</w:t></w:r></w:p>'}
async function makeDocx(a){
 const zip=await JSZip.loadAsync(await docFile.arrayBuffer()),f=zip.file("word/document.xml");if(!f)throw Error("DOCX sin word/document.xml");
 let xml=await f.async("string"),close=xml.lastIndexOf("</w:body>"),sect=xml.lastIndexOf("<w:sectPr"),body=sect>=0?sect:close;if(body<0)throw Error("No se encontró el cuerpo del Word.");
 const rows=[xmlPara("TRANSCRIPTUM · REGISTRO DE RECONSTRUCCIÓN",true),xmlPara("El cuerpo original se conserva íntegro. Este registro documenta límites y cotejos respaldados por coincidencia exacta de lema en el PDF; las señales dudosas no se aplican automáticamente."),xmlPara("RESUMEN",true),xmlPara("Párrafos examinados: "+a.paragraphs+" · Lemas estructurales: "+a.entries.length+" · Lemas hallados exactamente en PDF: "+a.entries.filter(x=>x.pages.length).length+" · Sin confirmación: "+a.entries.filter(x=>!x.pages.length).length),xmlPara("LEMAS ESTRUCTURALES Y PÁGINAS",true)];
 for(const e of a.entries)rows.push(xmlPara(e.lemma+" — "+(e.pages.length?"PDF p. "+e.pages.join(", ")+" · cotejo textual aproximado "+e.comparison.coverage+"% · página candidata "+(e.comparison.page||"sin determinar"):"SIN CORRESPONDENCIA EXACTA")+(e.comparison.missing.length?" · términos no localizados: "+e.comparison.missing.join(", "):"")));
 rows.push(xmlPara("PÁRRAFOS CON POSIBLES ENTRADAS FUSIONADAS",true));
 for(const p of a.multi)rows.push(xmlPara("Párrafo "+p.index+" · "+p.candidates.map(c=>c.lemma+" ["+(c.pages.length?"PDF p. "+c.pages.join(", "):"sin cotejo") +"]").join(" ; ")+" · "+p.text.slice(0,700)));
 rows.push(xmlPara("PÁRRAFOS SIN LEMA INICIAL EN NEGRITA",true));
 for(const p of a.unmarked.slice(0,1200))rows.push(xmlPara("Párrafo "+p.index+" · "+p.text.slice(0,700)));
 xml=xml.slice(0,body)+rows.join("")+xml.slice(body);zip.file("word/document.xml",xml);
 return zip.generateAsync({type:"blob",mimeType:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",compression:"DEFLATE"});
}
async function startAnalysis(startPage,endPage){
 if(!pdfFile||!docFile){status("Importa o abre el PDF y el Word originales.");return}
 run.disabled=true;dl.disabled=rep.disabled=true;activePdfBytes=0;startedAt=Date.now();lastProgress=0;lastProgressAt=startedAt;progressRate=0;progress(1,"Preparando análisis","Abriendo los dos documentos…");
 try{
  status("Leyendo estructura XML del DOCX…");progress(3,"Lectura del Word","Analizando párrafos, estilos y negritas…");
  const z=await JSZip.loadAsync(await docFile.arrayBuffer()),part=z.file("word/document.xml");if(!part)throw Error("No se encontró document.xml");
  const paras=parseDocx(await part.async("string"));const fp=fingerprint(pdfFile);
  status("Cotejando PDF por páginas. El progreso se conserva para reanudar…");progress(5,"Cotejo del PDF","Tramo solicitado: páginas "+startPage+"–"+endPage+". Se reutilizarán las páginas anteriores guardadas.");
  const pdf=await extractPages(pdfFile,fp,startPage,endPage);
  status("Limitando el Word al final del tramo PDF…");
  const lastPageText=pdf.index.get(pdf.total)||"";
  const limited=limitWordToPdfEnd(paras,lastPageText);
  if(limited.cutoff.startsWith("no localizado"))throw new Error("No se pudo encontrar en el Word una palabra de cierre de la última página PDF. No se analizará el Word completo; las páginas PDF ya procesadas quedaron guardadas para reintentar.");
  status("Reconstruyendo mapa de límites y correspondencias…");
  progress(92,"Segmentación de entradas","PDF: "+pdf.total+" páginas · Word: hasta el cierre de la última página.");
  const seg=segment(limited.paragraphs,pdf);
  result={...seg,pdf:{total:pdf.total,pdfTotal:pdf.pdfTotal,startPage:Number(startPage)||1,ocrPages:pdf.ocrPages,reused:pdf.reused},wordCutoff:limited.cutoff,fingerprint:fp};
  try{localStorage.setItem("transcriptum-checkpoint:"+fp,String(pdf.total));localStorage.setItem("transcriptum-last-range:"+fp,JSON.stringify({start:Number(startPage)||1,end:pdf.total,savedAt:Date.now()}))}catch(_){}
  $("stats").textContent="PDF: páginas "+startPage+"–"+pdf.total+" (de "+pdf.pdfTotal+") · Word hasta: "+limited.cutoff+" · OCR nuevas: "+pdf.ocrPages+" · páginas recuperadas: "+pdf.reused+" · párrafos: "+seg.paragraphs+" · lemas: "+seg.entries.length+" · posibles fusiones: "+seg.multi.length+" · sin lema inicial: "+seg.unmarked.length;
  $("pt").textContent="Cotejo página por página completado. El índice de páginas quedó guardado localmente para reanudar sin repetir trabajo.";
  $("wt").textContent="Word analizado desde word/document.xml. No se convirtió a texto plano para reconstruir la estructura; los estilos originales permanecen intactos.";
  $("issues").textContent=["LEMAS",...seg.entries.map(e=>e.lemma+" → "+(e.pages.length?"PDF p. "+e.pages.join(", ")+" · cotejo "+e.comparison.coverage+"%":"SIN CONFIRMACIÓN")), "", "POSIBLES FUSIONES",...seg.multi.map(p=>"Párrafo "+p.index+": "+p.candidates.map(c=>c.lemma+" ("+(c.pages.length?"confirmado en PDF":"sin cotejo")+")").join(" / ")), "", "PÁRRAFOS SIN LEMA INICIAL: "+seg.unmarked.length].join("\n");
  $("out").classList.remove("hidden");dl.disabled=rep.disabled=false;
  status("Cotejo terminado hasta la página "+pdf.total+". "+limited.cutoff+". No se aplicaron divisiones dudosas.");progress(100,"Análisis y cotejo completados","Tramo "+startPage+"–"+pdf.total+" guardado. La próxima tanda podrá continuar desde la página "+(pdf.total+1)+".");
 }catch(e){status("Error durante el procesamiento: "+(e.message||e));progress(0,"Proceso interrumpido",e.message||String(e))}
 finally{run.disabled=false}
}
 function checkpointFor(file){try{return Number(localStorage.getItem("transcriptum-checkpoint:"+fingerprint(file))||0)}catch(_){return 0}}
 function openRangeDialog(){
  if(!pdfFile||!docFile){status("Importa o abre el PDF y el Word originales.");return}
  const dlg=$("rangeDialog"),from=$("rangeFrom"),to=$("rangeTo"),last=checkpointFor(pdfFile),start=last+1;
  $("rangePrompt").textContent=last>0?"La última tanda guardada terminó en la página "+last+". ¿Seguimos desde la página "+start+"?":"Todavía no hay una tanda completada. ¿Hasta qué página del PDF querés analizar?";
  from.value=String(start);to.min=String(start);to.value=String(start+14);
  try{const saved=JSON.parse(localStorage.getItem("transcriptum-last-range:"+fingerprint(pdfFile))||"null");if(saved&&saved.end>=start)to.value=String(saved.end)}catch(_){}
  dlg.showModal();
 }
 run.onclick=openRangeDialog;
 $("rangeCancel").onclick=()=>$("rangeDialog").close();
 $("rangeConfirm").onclick=async()=>{
  const start=Math.max(1,parseInt($("rangeFrom").value,10)||1),end=Math.max(start,Math.min(5000,parseInt($("rangeTo").value,10)||start));
  $("rangeDialog").close();run.disabled=true;await startAnalysis(start,end);
 };
dl.onclick=async()=>{if(!result)return;dl.disabled=true;try{status("Generando DOCX con el original preservado y el registro estructural…");progress(96,"Preparando exportación","Construyendo el documento Word…");const b=await makeDocx(result);save(b,docFile.name.replace(/\.docx$/i,"")+"_TRANSCRIPTUM_reconstruccion.docx");status("DOCX generado. El original y sus estilos se conservan; el registro separa coincidencias comprobadas de casos pendientes.");progress(100,"Exportación terminada","El Word de trabajo se descargó correctamente.")}catch(e){status("Error al generar DOCX: "+e.message)}finally{dl.disabled=false}};
rep.onclick=async()=>{if(!result)return;rep.disabled=true;try{const a=result,zip=new JSZip(),header=["TRANSCRIPTUM · RECONSTRUCCIÓN Y COTEJO","PDF: "+pdfFile.name,"WORD: "+docFile.name,"Páginas PDF: "+a.pdf.total,"OCR nuevas: "+a.pdf.ocrPages,"Páginas recuperadas: "+a.pdf.reused,"Párrafos Word: "+a.paragraphs,"Lemas detectados: "+a.entries.length,"Posibles fusiones: "+a.multi.length,"Párrafos sin lema inicial: "+a.unmarked.length].join("\n");zip.file("00_LEEME.txt",header+"\n\nEl informe se divide en archivos numerados para evitar límites de tamaño. El JSON contiene todos los datos estructurados.\n");zip.file("datos_completos.json",JSON.stringify({pdf:{name:pdfFile.name,...a.pdf},word:docFile.name,paragraphs:a.paragraphs,entries:a.entries,multipleBoldParagraphs:a.multi,paragraphsWithoutInitialLemma:a.unmarked},null,2));const groups=(items,size)=>{const out=[];for(let i=0;i<items.length;i+=size)out.push(items.slice(i,i+size));return out};groups(a.entries,150).forEach((g,i)=>zip.file("lemas_"+String(i+1).padStart(3,"0")+".txt",g.map(e=>["Párrafo: "+e.index,"Lema: "+e.lemma,"Páginas PDF: "+(e.pages.join(", ")||"SIN CONFIRMACIÓN"),"Coincidencia textual aproximada: "+(e.comparison?.coverage??0)+"%","Términos no localizados: "+(e.comparison?.missing||[]).join(", "),"Texto íntegro: "+e.text,""].join("\n")).join("\n")));groups(a.multi,100).forEach((g,i)=>zip.file("posibles_fusiones_"+String(i+1).padStart(3,"0")+".txt",g.map(p=>["Párrafo: "+p.index,"Candidatos: "+p.candidates.map(x=>x.lemma+" (PDF: "+x.pages.join(", ")+")").join(" | "),"Texto íntegro: "+p.text,""].join("\n")).join("\n")));groups(a.unmarked,150).forEach((g,i)=>zip.file("parrafos_sin_lema_"+String(i+1).padStart(3,"0")+".txt",g.map(p=>"Párrafo "+p.index+"\n"+p.text).join("\n\n")));const blob=await zip.generateAsync({type:"blob",compression:"DEFLATE"});save(blob,"TRANSCRIPTUM_informe_completo.zip");status("Informe completo descargado en ZIP. Incluye todos los bloques TXT y los datos JSON.");}catch(e){status("No se pudo generar el paquete de informes: "+e.message)}finally{rep.disabled=false}};
})();