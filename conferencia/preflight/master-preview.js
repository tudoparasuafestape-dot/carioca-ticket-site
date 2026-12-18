'use strict';
const STORAGE='CT_PORTAL_PRODUTOR_PROD_SESSION_V1';
const APP='https://script.google.com/macros/s/AKfycbz28keO65PIIElB8dWMBt8nnEBw9CzBxWnc6nOhAKKGNDkMZnYbWjrhTtr_v-lEI2IAJA/exec';
const $=id=>document.getElementById(id);
const origin=location.origin;
const names=['home','evento','evento-v2','checkout','checkout-v2'];
const ids=/^[A-Za-z0-9][A-Za-z0-9_-]{1,179}$/;
let generation=0, pending;
function session(){try{
 const value=JSON.parse(sessionStorage.getItem(STORAGE)||localStorage.getItem(STORAGE)||'null');
 return typeof value?.token==='string'&&value.token&&(!value.expiraEm||Date.parse(value.expiraEm)>Date.now())?value.token:null;
}catch(_){return null;}}
function remove(){
 generation++;
 $('views').replaceChildren();
 if(pending)pending.cancel(new Error('PREVIA_CANCELADA'));
}
// Bounded Master courier transport policy. The server still authenticates both signatures and
// validates expiry, purpose and Master session. Browser recognition only limits wait and file size.
function politicaMaloteMaster(texto,agora){
 try{
  const e=JSON.parse(texto),m=JSON.parse(e.raw);
  if(m?.type==='CT_MALOTE_PEDIDO_V1'&&['ler_contexto_recibo','registrar_recibo','confirmar_recibo','ensaiar_abertura'].includes(m.op)&&
     /^[a-f0-9]{64}$/.test(e.mac||'')&&Number.isSafeInteger(m.validUntil)){
   const restante=m.validUntil-agora;
   if(restante<=1500||restante>300000)throw Error('MALOTE_VENCIDO_OU_INVALIDO');
   const leitura=m.op==='ler_contexto_recibo';
   return {leitura,espera:Math.min(150000,restante-1500),maxBytes:leitura?4000:3200};
  }
 }catch(e){if(e?.message==='MALOTE_VENCIDO_OU_INVALIDO')throw e;}
 return {leitura:false,espera:65000,maxBytes:3200};
}
function serverRead(token,keys,metodo='ctMasterPreviaDoisCheckoutsPROD',esperaMalote=65000){
 if(!['ctMasterPreviaDoisCheckoutsPROD','ctMasterPublicacaoMaloteReciboPROD'].includes(metodo)) throw Error('RPC_FORA_DO_ESCOPO');
 if(pending)pending.cancel(Error('PREVIA_CANCELADA'));
 return new Promise((resolve,reject)=>{
  const id='MASTER-PREVIA-'+crypto.randomUUID(), frame=document.createElement('iframe'), form=document.createElement('form');
  frame.name='rpc_'+id;frame.hidden=true;form.hidden=true;form.action=APP;form.target=frame.name;form.method='POST';
  for(const [name,value] of Object.entries({ctMinhaCariocaAction:'portalRpc',ctMinhaCariocaRequestId:id,metodo,argsJson:JSON.stringify([token,...keys])})){
   const f=document.createElement('input');f.type='hidden';f.name=name;f.value=value;form.append(f);
  }
  let timer;
  function end(){clearTimeout(timer);window.removeEventListener('message',receive);frame.remove();form.remove();pending=null;}
  function receive(e){
   if(e.origin!=='https://script.google.com'&&!/^https:\/\/[a-z\d-]+-script\.googleusercontent\.com$/.test(e.origin))return;
   let it=e.source,found=false;try{for(let i=0;i<5&&it&&it!==window;i++,it=it.parent){if(it===frame.contentWindow){found=true;break;}}}catch(_){}
   const d=e.data;if(!found||d?.id!==id||d.ctMinhaCariocaPost!==true)return;
   end();if(d.ok===true)resolve(d.resultado);
   else reject(Error(/^CT_PREVIA_[A-Z_]{1,65}$/.test(d.erro||'')?d.erro:'PREVIA_MASTER_INDISPONIVEL'));
  }
  pending={cancel:(err)=>{end();reject(err);}};
  window.addEventListener('message',receive);
  // The official read can finish after 65 s; don't abandon a successful read (observed at 81.178 s).
  // The private receipt channel also gets the bounded wait; no retry or expiry extension.
  const budgetMs=metodo==='ctMasterPreviaDoisCheckoutsPROD'?120000:esperaMalote;
  timer=setTimeout(()=>pending?.cancel(Error('PREVIA_MASTER_TIMEOUT')),budgetMs);
  document.body.append(frame,form);
  try{form.submit();}catch(_){pending.cancel(Error('PREVIA_MASTER_INDISPONIVEL'));}
 });
}
const validSha=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
const captureJSON=x=>JSON.stringify(x).replace(/[<>&\u2028\u2029]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
async function data(d,keys){
 const [event,type,lot]=keys, a=d?.oferta,b=d?.cotacao,e=d?.evento,c=d?.capa;
 if(d?.modo!=='MASTER_DOIS_CHECKOUTS_SEM_COMPRA_V1'||d.compraHabilitada!==false||d.vendasAbertas!==false||d.autorizaPublicacao!==false||
   a?.sucesso!==true||a.eventoId!==event||a.tipo?.id!==type||a.lote?.id!==lot||e?.id!==event||
   b?.source!=='POLITICA_OFICIAL'||b.degradado!==false||b.eventoId!==event||b.tipoId!==type||b.loteId!==lot||
   b.subtotalCents!==a.lote.precoBaseCentavos||b.totalCents!==b.subtotalCents+b.buyerFeeCents||!b.revisao||
   ![b.subtotalCents,b.buyerFeeCents,b.totalCents].every(x=>Number.isSafeInteger(x)&&x>=0)||
   !a.grade?.revisao||typeof a.grade.obrigatoria!=='boolean'||!Array.isArray(a.grade.tamanhos)||
   a.grade.tamanhos.length>12||a.grade.obrigatoria!==(a.grade.tamanhos.length>0)||
   !a.grade.tamanhos.every(s=>s&&/^[A-Z0-9][A-Z0-9_-]{0,11}$/.test(s.tamanho)&&(s.limite===null||Number.isSafeInteger(s.limite)&&s.limite>=0))||
   !validSha(c?.sha)||typeof c?.png!=='string'||c.png.length>5592408||
   !/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(c.png)||!c.revision||
   !Number.isFinite(e?.dropoff?.latitude)||!Number.isFinite(e?.dropoff?.longitude)||!e.dropoff.addressKey||
   Math.abs(Date.now()-Date.parse(d.emitidoEm))>120000||!Number.isFinite(Date.parse(d.emitidoEm)))
     throw Error('PREVIA_DADOS_NAO_CONFIRMADOS');
 if(await digest(Uint8Array.from(atob(c.png),x=>x.charCodeAt(0)))!==c.sha)throw Error('PREVIA_PNG_DIVERGENTE');
 return {oferta:a,cotacao:b,evento:e,capa:c,emitidoEm:d.emitidoEm};
}
async function manifest(){
 const r=await fetch('renderers.json',{cache:'no-store',redirect:'error',credentials:'omit'});
 if(!r.ok)throw Error('PREVIA_RENDERIZADORES_INDISPONIVEIS');
 const m=await r.json();
 return Promise.all(names.map(async n=>{
  const hash=m[n]?.sha,file=m[n]?.file;
  if(!validSha(hash)||file!==n+'.gz.b64')throw Error('PREVIA_REVISAO_INVALIDA');
  const res=await fetch(file,{cache:'no-store',redirect:'error',credentials:'omit'});
  if(!res.ok)throw Error('PREVIA_RENDERIZADOR_INDISPONIVEL');
  const encoded=await res.text();
  if(encoded.length<1||encoded.length>375000||!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))throw Error('PREVIA_REVISAO_INVALIDA');
  const compressed=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
  const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'));
  const reader=stream.getReader();let size=0;const chunks=[];
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1000000){await reader.cancel();throw Error('PREVIA_REVISAO_INVALIDA');}chunks.push(value);}
  const bytes=await new Blob(chunks).arrayBuffer();
  if(bytes.byteLength>1000000||await digest(bytes)!==hash)throw Error('PREVIA_REVISAO_DIVERGENTE');
  return {n,hash,source:new TextDecoder().decode(bytes)};
 }));
}
function draw(info,payload){
 const frame=document.createElement('iframe');frame.setAttribute('sandbox','allow-scripts');
 frame.setAttribute('referrerpolicy','no-referrer');frame.title=({'home':'Home, sem compra','evento':'Evento clássico, sem compra','evento-v2':'Evento v2, sem compra','checkout':'Checkout clássico, sem compra','checkout-v2':'Checkout v2, sem compra'})[info.n];
 const section=document.createElement('section'),h=document.createElement('h2');h.textContent=frame.title;section.append(h,frame);
 const marker='/*__CT_PREVIA_INPUT__*/null';
 if(info.source.split(marker).length!==2)throw Error('PREVIA_RENDERIZADOR_INVALIDO');
 frame.srcdoc=info.source.replace(marker,()=>captureJSON(payload));
 return section;
}
$('form').hidden=!session();
$('status').textContent=session()?'Informe os códigos da oferta pausada.':'Entre no Portal como Master e recarregue.';
$('form').addEventListener('input',remove);
$('form').addEventListener('submit',async ev=>{
 ev.preventDefault();remove();
 const check=++generation, token=session(), codes=['event','ticket','lot'].map(id=>$(id).value.trim());
 if(!token||!codes[0].startsWith('EVT-')||!codes.every(x=>ids.test(x))){$('status').textContent='Confira a sessão e os três códigos.';return;}
 $('status').textContent='Consultando oferta, taxa, capa e GPS no Master…';
 try{
  const [v,read]=await Promise.all([manifest(),serverRead(token,codes)]), safe=await data(read,codes);
  if(generation!==check||session()!==token||document.hidden)return;
  const elements=v.map(x=>draw(x,safe));$('views').replaceChildren(...elements);
  $('status').textContent='Prévia somente leitura. Revise as cinco telas. Este resultado não libera vendas.';
 }catch(e){
  if(generation===check)$('status').textContent='A prévia não abriu: '+(/^(CT_)?PREVIA_[A-Z_]{3,65}$/.test(e.message)?e.message:'PREVIA_INDISPONIVEL')+'.';
 }
});
window.addEventListener('pagehide',remove);document.addEventListener('visibilitychange',()=>{if(document.hidden)remove();});
window.addEventListener('storage',e=>{if(!e.key||e.key===STORAGE)remove();});


/* Load only in the official Master preview, with its existing private RPC
 * adapter. Signed files are passed as text, never rendered or logged. */
function ctMontarMaloteMasterUI_() {
 const token=session();
 if(!token)return;
 const wrap=document.createElement('section');
 const heading=document.createElement('h2');heading.textContent='Comprovante técnico de publicação';
 const form=document.createElement('form');
 const input=document.createElement('input');input.type='file';input.accept='.json,application/json';input.required=true;
 input.setAttribute('aria-label','Arquivo assinado do verificador');
 const button=document.createElement('button');button.type='submit';button.textContent='Conferir arquivo assinado';
 const status=document.createElement('output');status.setAttribute('role','status');
 const download=document.createElement('a');download.hidden=true;download.download='resposta-publicador.json';
 download.textContent='Baixar confirmação assinada';
 let url='';
 function clear(){if(url)URL.revokeObjectURL(url);url='';download.hidden=true;download.removeAttribute('href');}
 form.addEventListener('submit',async e=>{
  e.preventDefault();clear();const f=input.files?.[0];
  if(!f||f.size<1||f.size>12000||session()!==token){status.textContent='Confira o arquivo e a sessão Master.';return;}
  input.disabled=true;button.disabled=true;status.textContent='Conferindo assinatura e revisão…';
  try{
   const texto=await f.text(), politica=politicaMaloteMaster(texto,Date.now());
   if(politica.leitura)status.textContent='Lendo a oferta oficial. Nenhuma compra será feita. Aguarde até 2 min 30 s.';
   else if(politica.espera>65000)status.textContent='Aguardando o registro ou a confirmação do Master. Nenhuma compra será feita.';
   const out=await serverRead(token,[texto],'ctMasterPublicacaoMaloteReciboPROD',politica.espera);
   if(session()!==token||document.hidden||!out||typeof out.raw!=='string'||!validSha(out.mac))
     throw Error('RESPOSTA_NAO_CONFIRMADA');
   const resposta=JSON.stringify({raw:out.raw,mac:out.mac});
   if(politica.leitura?new TextEncoder().encode(resposta).length>politica.maxBytes:out.raw.length>politica.maxBytes)
     throw Error('RESPOSTA_NAO_CONFIRMADA');
   url=URL.createObjectURL(new Blob([resposta],{type:'application/json'}));
   download.href=url;download.hidden=false;
   status.textContent='Resposta pronta para verificação. Isso não abre vendas.';
  }catch(err){status.textContent=err?.message==='MALOTE_VENCIDO_OU_INVALIDO'
    ?'O malote venceu. Gere um novo no verificador.'
    :err?.message==='PREVIA_MASTER_TIMEOUT'
      ?'O publicador excedeu o tempo de espera. Não houve nova tentativa automática.'
      :'O publicador não devolveu uma resposta válida. Confira a sessão e o prazo do arquivo.';}
  finally{input.disabled=false;button.disabled=false;input.value='';}
 });
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();});
 window.addEventListener('pagehide',clear);
 window.addEventListener('storage',e=>{if(!e.key||e.key===STORAGE)clear();});
 form.append(input,button);wrap.append(heading,form,status,download);
 document.body.insertBefore(wrap,$('views'));
}
ctMontarMaloteMasterUI_();
