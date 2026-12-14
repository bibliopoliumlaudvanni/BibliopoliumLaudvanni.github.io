/* TRANSCRIPTUM · conexión directa con Dropbox mediante OAuth PKCE.
   El token se conserva solo en sessionStorage. No se incluyen secretos en el repositorio. */
(()=>{
"use strict";
const $=id=>document.getElementById(id);
const APPKEY_STORE="transcriptum_dropbox_app_key";
const DEFAULT_APP_KEY="pottzy4z36bvilj";
const TOKEN_STORE="transcriptum_dropbox_access_token";
const STATE_STORE="transcriptum_dropbox_oauth_state";
const VERIFIER_STORE="transcriptum_dropbox_pkce_verifier";
const FOLDER="/Biblioporium Transcriptum";
// Los documentos están en el namespace personal confirmado de Dropbox.

const PDF_NAME="Blanquez F. Agustin. Diccionario latino-español.pdf";
const DOCX_NAME="Blanquez_diccionario_A-Z_completo.docx";
const REDIRECT=location.origin+location.pathname;
let token=sessionStorage.getItem(TOKEN_STORE)||"";
function status(s){const n=$("dbxStatus");if(n)n.textContent=s}
function b64url(bytes){let s="";bytes.forEach(x=>s+=String.fromCharCode(x));return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"")}
async function digest(s){return await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))}
function randomString(n=64){const a=new Uint8Array(n);crypto.getRandomValues(a);return b64url(a)}
function appKey(){return ($("dbxAppKey")?.value||localStorage.getItem(APPKEY_STORE)||DEFAULT_APP_KEY).trim()}
async function connect(){
 const key=appKey();if(!key){status("Primero introduce el App key de tu aplicación Dropbox.");return}
 localStorage.setItem(APPKEY_STORE,key);
 const verifier=randomString(64),state=randomString(24),challenge=b64url(new Uint8Array(await digest(verifier)));
 sessionStorage.setItem(VERIFIER_STORE,verifier);sessionStorage.setItem(STATE_STORE,state);
 const u=new URL("https://www.dropbox.com/oauth2/authorize");
 u.search=new URLSearchParams({client_id:key,response_type:"code",redirect_uri:REDIRECT,code_challenge:challenge,code_challenge_method:"S256",state,force_reapprove:"true"}).toString();
 location.href=u.toString();
}
async function exchangeCode(){
 const q=new URLSearchParams(location.search),code=q.get("code"),state=q.get("state");
 if(!code)return;
 const expected=sessionStorage.getItem(STATE_STORE),verifier=sessionStorage.getItem(VERIFIER_STORE);
 history.replaceState({},document.title,REDIRECT);
 if(!state||state!==expected||!verifier){status("No se pudo validar la autorización de Dropbox. Intenta conectar nuevamente.");return}
 try{
  status("Finalizando autorización de Dropbox…");
  const body=new URLSearchParams({code,grant_type:"authorization_code",client_id:appKey(),redirect_uri:REDIRECT,code_verifier:verifier});
  const r=await fetch("https://api.dropboxapi.com/oauth2/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body});
  const data=await r.json();if(!r.ok)throw new Error(data.error_description||data.error||"Error al autorizar");
  token=data.access_token;sessionStorage.setItem(TOKEN_STORE,token);
  sessionStorage.removeItem(STATE_STORE);sessionStorage.removeItem(VERIFIER_STORE);
  status("Dropbox conectado correctamente. Pulsa «Buscar documentos».");
 }catch(e){status("No se pudo completar la conexión: "+e.message)}
}
async function api(path,body){
 const r=await fetch("https://api.dropboxapi.com/2/"+path,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(body)});
 const d=await r.json();if(!r.ok)throw new Error(d.error_summary||d.error||("Dropbox API "+r.status));return d;
}
async function findFiles(){
 if(!token){status("Primero conecta tu cuenta de Dropbox.");return}
 status("Buscando los documentos en "+FOLDER+"…");
 try{
  const d=await api("files/list_folder",{path:FOLDER,recursive:false});
  const pdf=d.entries.find(x=>x[".tag"]==="file"&&x.name===PDF_NAME);
  const doc=d.entries.find(x=>x[".tag"]==="file"&&x.name===DOCX_NAME);
  if(!pdf||!doc)throw new Error("No se encontraron ambos archivos. Comprueba los nombres y la carpeta.");
  $("dbxPdfInfo").textContent=pdf.name+" · "+(pdf.size/1048576).toFixed(2)+" MB";
  $("dbxDocInfo").textContent=doc.name+" · "+(doc.size/1048576).toFixed(2)+" MB";
  window.__transcriptumDropboxFiles={pdf,doc};
  status("Los dos documentos están localizados. Pulsa «Importar desde Dropbox» para cargarlos en los visores.");
 }catch(e){status("Error al buscar: "+e.message)}
}
function ensureProgress(){
 let wrap=$("dbxProgressWrap");
 if(wrap)return wrap;
 const host=$("dbxStatus");if(!host)return null;
 wrap=document.createElement("div");wrap.id="dbxProgressWrap";wrap.style.cssText="display:none;margin-top:10px";
 const label=document.createElement("div");label.id="dbxProgressLabel";label.style.cssText="font-size:13px;margin-bottom:5px";
 const track=document.createElement("div");track.style.cssText="height:12px;background:#dfe5eb;border-radius:99px;overflow:hidden";
 const bar=document.createElement("div");bar.id="dbxProgressBar";bar.style.cssText="height:100%;width:0%;background:#315d85;transition:width .15s ease";
 track.appendChild(bar);wrap.append(label,track);host.insertAdjacentElement("afterend",wrap);return wrap;
}
function showProgress(name,loaded,total){
 const wrap=ensureProgress();if(!wrap)return;
 wrap.style.display="block";
 const mb=n=>(n/1048576).toFixed(1)+" MB";
 const pct=total>0?Math.min(100,loaded/total*100):null;
 $("dbxProgressLabel").textContent=pct===null
  ?"Descargando "+name+": "+mb(loaded)+" recibidos…"
  :"Descargando "+name+": "+pct.toFixed(1)+"% ("+mb(loaded)+" de "+mb(total)+")";
 $("dbxProgressBar").style.width=pct===null?"indefinido":pct.toFixed(1)+"%";
}
async function downloadFile(file){
 const path=file.id||file.path_lower||file.path_display;
 const r=await fetch("https://content.dropboxapi.com/2/files/download",{method:"POST",headers:{Authorization:"Bearer "+token,"Dropbox-API-Arg":JSON.stringify({path})}});
 if(!r.ok){let t="";try{t=await r.text()}catch{}throw new Error("No se pudo descargar «"+(file.name||"archivo")+"» usando "+String(path)+" ("+r.status+"): "+t.slice(0,220))}
 const total=Number(r.headers.get("content-length"))||Number(file.size)||0;
 if(!r.body||!r.body.getReader){
  const blob=await r.blob();showProgress(file.name,blob.size,total||blob.size);return blob;
 }
 const reader=r.body.getReader(),chunks=[];let loaded=0;
 showProgress(file.name,0,total);
 while(true){
  const part=await reader.read();if(part.done)break;
  chunks.push(part.value);loaded+=part.value.byteLength;showProgress(file.name,loaded,total);
 }
 const blob=new Blob(chunks,{type:file.name&&file.name.toLowerCase().endsWith(".pdf")?"application/pdf":"application/vnd.openxmlformats-officedocument.wordprocessingml.document"});
 showProgress(file.name,loaded,total||loaded);
 return blob;
}
async function persistOriginal(key,blob,name,type){
 const db=await new Promise((resolve,reject)=>{
  const q=indexedDB.open("transcriptum-vault",1);
  q.onupgradeneeded=()=>{if(!q.result.objectStoreNames.contains("documents"))q.result.createObjectStore("documents")};
  q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);
 });
 await new Promise((resolve,reject)=>{
  const tx=db.transaction("documents","readwrite");
  tx.objectStore("documents").put({blob,name,size:blob.size,type,savedAt:new Date().toISOString(),source:"dropbox"},key);
  tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);
 });
}
async function importFiles(){
 const f=window.__transcriptumDropboxFiles;if(!f){await findFiles();return}
 $("dbxImport").disabled=true;
 try{
  status("Descargando PDF original desde Dropbox…");
  const pb=await downloadFile(f.pdf);
  if(pb.size<1000)throw new Error("El PDF descargado parece incompleto.");
  status("PDF recibido ("+(pb.size/1048576).toFixed(1)+" MB). Descargando Word…");
  const wb=await downloadFile(f.doc);
  if(wb.size<1000)throw new Error("El Word descargado parece incompleto.");
  pdfFile=new File([pb],f.pdf.name,{type:"application/pdf"});
  docFile=new File([wb],f.doc.name,{type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"});
  status("Documentos descargados. Guardando copias locales para poder reanudar el trabajo…");
  await persistOriginal("original-pdf-plain",pb,f.pdf.name,"application/pdf");
  await persistOriginal("original-docx-plain",wb,f.doc.name,"application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  $("pdfn").textContent=f.pdf.name+" · Dropbox · "+(pb.size/1048576).toFixed(1)+" MB";
  $("docxn").textContent=f.doc.name+" · Dropbox · "+(wb.size/1048576).toFixed(1)+" MB";
  ready();
  status("¡Importación terminada! PDF y Word están cargados en TRANSCRIPTUM y listos para procesar y cotejar.");
  const pw=$("dbxProgressWrap");if(pw)pw.style.display="none";
 }catch(e){status("Error al importar: "+e.message)}
 finally{$("dbxImport").disabled=false}
}
async function disconnect(){
 const oldToken=token;
 token="";
 sessionStorage.removeItem(TOKEN_STORE);
 sessionStorage.removeItem(STATE_STORE);
 sessionStorage.removeItem(VERIFIER_STORE);
 window.__transcriptumDropboxFiles=null;
 if(!oldToken){status("Sesión local desconectada. No había un token activo para revocar.");return}
 status("Desconectando y revocando el token de Dropbox…");
 try{
  const r=await fetch("https://api.dropboxapi.com/2/auth/token/revoke",{method:"POST",headers:{Authorization:"Bearer "+oldToken}});
  if(!r.ok)throw new Error("Dropbox respondió "+r.status);
  status("Token revocado y sesión local desconectada. Al volver a conectar se solicitará aprobar nuevamente la aplicación.");
 }catch(e){
  status("Sesión local desconectada, pero Dropbox no confirmó la revocación: "+e.message+". Al conectar se forzará igualmente una nueva aprobación.");
 }
}
function init(){
 const key=DEFAULT_APP_KEY;if($("dbxAppKey"))$("dbxAppKey").value=key;localStorage.setItem(APPKEY_STORE,key);
 if(token)status("Hay una sesión de Dropbox activa en esta pestaña. Pulsa «Buscar documentos».");
 $("dbxConnect")?.addEventListener("click",connect);
 $("dbxFind")?.addEventListener("click",findFiles);
 $("dbxImport")?.addEventListener("click",importFiles);
 $("dbxDisconnect")?.addEventListener("click",disconnect);
 exchangeCode();
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();