/* TRANSCRIPTUM reconstruction engine v1 */
(()=>{"use strict";
const $=id=>document.getElementById(id),run=$("run"),dl=$("download"),rep=$("report");
if(!run||!dl||!rep)return;
const W="http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[‐‑‒–—]/g,"-").replace(/\s+/g," ").trim();
const words=s=>norm(s).match(/[\p{L}\p{M}\p{N}]+(?:[-’'][\p{L}\p{M}\p{N}]+)*/gu)||[];
const esc=s=>String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
let audit=null;const status=s=>$("status").textContent=s;
function txt(n){return [...n.getElementsByTagNameNS(W,"t")].map(x=>x.textContent).join("")}
function bold(r){const b=r.getElementsByTagNameNS(W,"b")[0];return !!b&&b.getAttributeNS(W,"val")!=="0"}
function parse(xml){
 const d=new DOMParser().parseFromString(xml,"application/xml");if(d.querySelector("parsererror"))throw Error("XML DOCX inválido");
 return [...d.getElementsByTagNameNS(W,"p")].map((p,i)=>{
  const t=txt(p).replace(/\s+/g," ").trim(),rs=[...p.getElementsByTagNameNS(W,"r")].filter(r=>txt(r).trim()),br=rs.filter(bold).map(txt).map(x=>x.trim()).filter(Boolean);
  const heading=/^[A-ZÁÉÍÓÚÜÑ]$/.test(t),first=rs[0],lemma=!heading&&first&&bold(first)&&br[0]&&br[0].length<=90?br[0].replace(/^[\s,;:.]+|[\s,;:.]+$/g,""):"";
  return {index:i+1,text:t,lemma,boldRuns:br,heading};
 }).filter(x=>x.text);
}
async function pdfPages(file){
 const pdf=await pdfjsLib.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise,pages=[];let worker=null,ocr=0;
 for(let n=1;n<=pdf.numPages;n++){
  status("Lectura PDF: página "+n+" de "+pdf.numPages+" · "+Math.round(n/pdf.numPages*100)+"%");
  const p=await pdf.getPage(n),tc=await p.getTextContent();let t=tc.items.map(x=>x.str).join(" ").replace(/\s+/g," ").trim();
  if(t.length<45){if(!worker)worker=await Tesseract.createWorker($("lang").value,1,{logger:m=>{if(m.status==="recognizing text")status("OCR página "+n+" · "+Math.round(m.progress*100)+"%")}});const vp=p.getViewport({scale:+$("scale").value||2}),c=document.createElement("canvas");c.width=Math.ceil(vp.width);c.height=Math.ceil(vp.height);await p.render({canvasContext:c.getContext("2d"),viewport:vp}).promise;t=(await worker.recognize(c)).data.text||"";c.width=c.height=1;ocr++}
  const w=words(t),terms=new Set(w);for(let j=0;j<w.length-1;j++)terms.add(w[j]+" "+w[j+1]);for(let j=0;j<w.length-2;j++)terms.add(w[j]+" "+w[j+1]+" "+w[j+2]);pages.push({page:n,terms});if(n%5===0)await new Promise(r=>setTimeout(r,0));
 }
 if(worker)await worker.terminate();return {pages,total:pdf.numPages,ocr};
}
function segment(paras,pages){
 const entries=paras.filter(p=>p.lemma&&!p.heading).map(p=>{const w=words(p.lemma),q=w.join(" "),exact=pages.filter(pg=>pg.terms.has(q)).map(pg=>pg.page),loose=exact.length?exact:pages.filter(pg=>pg.terms.has(w[0])).map(pg=>pg.page);return {...p,pages:loose,match:exact.length?"phrase-found":loose.length?"first-token-only":"not-found"}});
 const unmarked=paras.filter(p=>!p.heading&&!p.lemma&&p.text.length>25),multi=entries.filter(e=>e.boldRuns.length>1);
 return {entries,unmarked,multi,paragraphs:paras.length};
}
function para(t,b=false){return '<w:p><w:pPr><w:spacing w:after="100"/></w:pPr><w:r>'+(b?'<w:rPr><w:b/></w:rPr>':'')+'<w:t xml:space="preserve">'+esc(t)+'</w:t></w:r></w:p>'}
async function exportDocx(r){
 const z=await JSZip.loadAsync(await docFile.arrayBuffer()),f=z.file("word/document.xml");if(!f)throw Error("DOCX sin document.xml");
 let x=await f.async("string"),sect=x.lastIndexOf("<w:sectPr"),i=sect>=0?sect:x.lastIndexOf("</w:body>");if(i<0)throw Error("No se encontró w:body");
 const a=[para("TRANSCRIPTUM · AUDITORÍA DE RECONSTRUCCIÓN LEXICOGRÁFICA",true),para("Anexo añadido sin modificar el cuerpo original. La presencia de un lema en una página no confirma la integridad de la entrada ni valida su transcripción."),para("RESUMEN",true),para("Párrafos: "+r.paragraphs+" · Lemas identificados por negrita inicial: "+r.entries.length+" · Sin localizar: "+r.entries.filter(e=>!e.pages.length).length+" · Párrafos sin lema: "+r.unmarked.length),para("ENTRADAS Y PÁGINAS",true)];
 for(const e of r.entries)a.push(para(e.lemma+" — "+(e.pages.length?"página(s) "+e.pages.join(", "):"NO LOCALIZADO")+" ["+e.match+"]"));
 a.push(para("PÁRRAFOS SIN LEMA ESTRUCTURAL",true));for(const p of r.unmarked.slice(0,1000))a.push(para("Párrafo "+p.index+": "+p.text.slice(0,500)));
 a.push(para("CRITERIO: señal de lema = primer tramo en negrita al inicio del párrafo. No se inventan ni corrigen lemas automáticamente."));
 z.file("word/document.xml",x.slice(0,i)+a.join("")+x.slice(i));return z.generateAsync({type:"blob",mimeType:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",compression:"DEFLATE"});
}
run.onclick=async()=>{
 if(!pdfFile||!docFile){status("Importa PDF y Word primero.");return}run.disabled=true;dl.disabled=rep.disabled=true;
 try{status("Inspeccionando estructura DOCX…");const z=await JSZip.loadAsync(await docFile.arrayBuffer()),f=z.file("word/document.xml");if(!f)throw Error("No se encontró document.xml");const paras=parse(await f.async("string"));const pdf=await pdfPages(pdfFile);status("Segmentando entradas y cotejando lemas…");const result=segment(paras,pdf.pages);audit={result,pdf};
 $("stats").textContent="Páginas: "+pdf.total+" · OCR: "+pdf.ocr+" · Párrafos: "+result.paragraphs+" · Lemas: "+result.entries.length+" · Localizados: "+result.entries.filter(e=>e.pages.length).length+" · No localizados: "+result.entries.filter(e=>!e.pages.length).length;
 $("pt").textContent="PDF procesado página por página. La coincidencia de lema es aproximada."; $("wt").textContent="DOCX inspeccionado a nivel XML; se usa negrita inicial como señal estructural sin alterar los estilos.";
 $("issues").textContent=["LEMAS",...result.entries.map(e=>e.lemma+" → "+(e.pages.length?"p. "+e.pages.join(", "):"NO LOCALIZADO")), "", "PÁRRAFOS SIN LEMA: "+result.unmarked.length,...result.unmarked.slice(0,100).map(p=>p.index+": "+p.text.slice(0,200)),"","MÚLTIPLES TRAMOS EN NEGRITA: "+result.multi.length,...result.multi.map(e=>e.index+": "+e.boldRuns.join(" / "))].join("\n");
 $("out").classList.remove("hidden");dl.disabled=rep.disabled=false;status("Auditoría estructural terminada. El Word original queda intacto; se generará un anexo verificable.");
 }catch(e){status("Error: "+e.message)}finally{run.disabled=false}
};
dl.onclick=async()=>{if(!audit)return;dl.disabled=true;status("Generando DOCX conservando el original…");try{const b=await exportDocx(audit.result);save(b,docFile.name.replace(/\.docx$/i,"")+"_TRANSCRIPTUM_auditoria.docx");status("DOCX de auditoría generado; cuerpo original y estilos preservados.")}catch(e){status("Error al exportar: "+e.message)}finally{dl.disabled=false}};
rep.onclick=()=>{if(!audit)return;const r=audit.result,L=["TRANSCRIPTUM · AUDITORÍA LEXICOGRÁFICA","PDF: "+pdfFile.name,"WORD: "+docFile.name,"Páginas: "+audit.pdf.total,"OCR: "+audit.pdf.ocr,"Párrafos: "+r.paragraphs,"Lemas: "+r.entries.length,"","LEMAS",...r.entries.map(e=>e.lemma+"\t"+(e.pages.join(",")||"NO LOCALIZADO")+"\t"+e.match),"","PÁRRAFOS SIN LEMA",...r.unmarked.map(p=>p.index+"\t"+p.text),"","MÚLTIPLES NEGRITAS",...r.multi.map(e=>e.index+"\t"+e.boldRuns.join(" / ")),"","Advertencia: coincidencia de lema no valida la entrada completa."];save(new Blob([L.join("\n")],{type:"text/plain;charset=utf-8"}),"transcriptum_auditoria.txt")};
})();