const regra=/^EVT-[A-Za-z0-9][A-Za-z0-9_-]{2,215}$/;
let dialog,estado,geracao=0;
const el=id=>document.getElementById('ctFocus'+id);
const status=s=>{el('Status').textContent=s;};
const rpc=q=>new Promise((resolve,reject)=>window.google.script.run.withSuccessHandler(resolve).withFailureHandler(reject).ctCapaFocoPortalPROD(q));
function montar(){
  if(dialog)return;
  dialog=document.createElement('dialog');
  dialog.className='ct-cover-picker';
  dialog.setAttribute('aria-labelledby','ctFocusTitle');
  dialog.innerHTML='<h2 id="ctFocusTitle">Enquadrar capa</h2>'+
    '<p>Use arte vertical <strong>4:5</strong>, de preferência <strong>1.080 × 1.350 px</strong>. Ponha título, data e logotipo dentro dos 80% centrais da área visível. A linha tracejada é a área segura.</p>'+
    '<p>O foco muda só a exibição na agenda, página do evento e checkout. Nenhuma imagem é recortada ou substituída ao salvar este enquadramento.</p>'+
    '<label for="ctFocusLocal">Prévia no dispositivo (opcional, sem enviar a imagem)</label>'+
    '<input type="file" id="ctFocusLocal" accept="image/jpeg,image/png,image/webp">'+
    '<div class="ct-cover-focus-preview" id="ctFocusPreview" hidden><img id="ctFocusImage" alt="Prévia 4:5 da capa"></div>'+
    '<div class="ct-cover-focus-control"><label for="ctFocusX">Foco horizontal (esquerda → direita)</label><input id="ctFocusX" type="range" min="0" max="100" step="1"><output id="ctFocusOX" for="ctFocusX"></output></div>'+
    '<div class="ct-cover-focus-control"><label for="ctFocusY">Foco vertical (topo → base)</label><input id="ctFocusY" type="range" min="0" max="100" step="1"><output id="ctFocusOY" for="ctFocusY"></output></div>'+
    '<p id="ctFocusStatus" role="status" aria-live="polite"></p>'+
    '<div class="ct-cover-actions"><button id="ctFocusSave" class="botao" type="button" disabled>Salvar enquadramento</button>'+
    ' <button id="ctFocusClose" class="botao botao-secundario" type="button">Fechar</button></div>';
  document.body.append(dialog);
  el('Save').addEventListener('click',salvar);
  el('Close').addEventListener('click',fechar);
  dialog.addEventListener('cancel',ev=>{ev.preventDefault();if(!estado?.busy)fechar();});
  for(const k of ['X','Y'])el(k).addEventListener('input',desenhar);
  el('Local').addEventListener('change',()=>{
    if(!estado||estado.busy)return;
    const f=el('Local').files[0];if(!f)return;
    if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>12*1024*1024){status('Use um JPG, PNG ou WebP de até 12 MB para a prévia local.');return;}
    if(estado.obj)URL.revokeObjectURL(estado.obj);
    estado.obj=URL.createObjectURL(f);prever(estado.obj);
  });
}
function desenhar(){
  const x=Number(el('X').value),y=Number(el('Y').value);
  el('OX').textContent=x+'%';el('OY').textContent=y+'%';
  window.CTEventCoverFocus.aplicar(el('Image'),{x,y});
}
function prever(src){
  const img=el('Image');el('Preview').hidden=true;
  img.onload=()=>{if(estado&&img.getAttribute('src')===src)el('Preview').hidden=false;};
  img.onerror=()=>{if(estado&&img.getAttribute('src')===src)el('Preview').hidden=true;};
  if(src)img.setAttribute('src',src);else img.removeAttribute('src');
}
function fechar(){
  if(estado?.busy)return;
  if(estado?.obj)URL.revokeObjectURL(estado.obj);
  const op=estado?.op;estado=null;++geracao;prever(null);dialog.close();op?.focus();
}
function travar(t){
  for(const k of ['X','Y','Save','Local'])el(k).disabled=t;
}
export async function abrirEnquadramento(eventId,op){
  if(!regra.test(eventId))return;
  montar();if(dialog.open)return;
  const n=++geracao;estado={eventId,op,busy:false,revisao:'',obj:''};el('Local').value='';
  el('X').value=50;el('Y').value=50;prever(null);desenhar();travar(true);
  dialog.showModal();status('Consultando o enquadramento salvo…');
  try{
    const r=await rpc({acao:'LER',eventId});
    if(n!==geracao)return;
    if(r?.ok!==true||r.eventId!==eventId||typeof r.revisao!=='string'||![r.x,r.y].every(x=>Number.isInteger(x)&&x>=0&&x<=100))throw Error();
    estado.revisao=r.revisao;el('X').value=r.x;el('Y').value=r.y;desenhar();
    if(typeof r.previewUrl==='string'&&/^https:\/\//.test(r.previewUrl))prever(r.previewUrl);
    travar(false);status('Ajuste o foco e confira a prévia antes de salvar.');
  }catch(_){if(n===geracao)status('Enquadramento indisponível. Confira sua sessão e tente novamente.');}
}
async function salvar(){
  if(!estado?.revisao||estado.busy)return;
  const v=estado,n=geracao;v.busy=true;travar(true);status('Salvando apenas o enquadramento…');
  try{
    const r=await rpc({acao:'SALVAR',eventId:v.eventId,revisao:v.revisao,x:Number(el('X').value),y:Number(el('Y').value)});
    if(n!==geracao)return;
    if(r?.codigo==='REVISAO_MUDOU'){v.revisao='';status('O foco mudou em outra aba. Feche e abra novamente para conferir.');return;}
    if(r?.ok!==true||r.eventId!==v.eventId||typeof r.revisao!=='string')throw Error();
    v.revisao=r.revisao;status('Enquadramento salvo. A arte e a situação das vendas não mudaram.');
  }catch(_){if(n===geracao)status('Não foi possível confirmar o salvamento. Confira a revisão antes de repetir.');}
  finally{if(n===geracao){v.busy=false;travar(!v.revisao);}}
}
