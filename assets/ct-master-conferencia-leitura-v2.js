'use strict';
// Apresentação somente leitura: não registra conferência nem abre exibição.
function montarLeituraConferenciaMaster(host,api){
 const d=host.ownerDocument, el=(tag,text)=>{const n=d.createElement(tag);if(text)n.textContent=text;return n;};
 const box=el('section');box.className='note';
 const b=el('button','Consultar pedidos para conferência');b.type='button';b.className='btn';
 const msg=el('p');msg.setAttribute('role','status');
 const out=el('ul');
 box.append(el('h3','Pedidos para conferência'),el('p','Consulta interna. Nenhum valor é exibido, e não há alteração no fechamento.'),b,msg,out);
 host.append(box);
 const rotulos=Object.freeze({CRIADO:'Criado',AGUARDANDO_PAGAMENTO:'Aguardando pagamento',PAGO:'Pago',
   PROCESSANDO:'Processando',CONCLUIDO:'Concluído',EXPIRADO:'Expirado'});
 const ativo=()=>box.isConnected&&api.ativo()===true;
 b.onclick=async()=>{
  if(b.disabled||!ativo())return;
  out.replaceChildren();msg.textContent='Consultando…';b.disabled=true;
  try{
   const r=await api.consultar();
   if(!ativo())return;
   if(r?.ok!==true||typeof r.revisao!=='string'||!/^[a-f0-9]{64}$/.test(r.revisao)||
      !Array.isArray(r.pedidos)||r.pedidos.length>400||
      r.pedidos.some(p=>!p||typeof p.pedido!=='string'||!/^[A-Za-z0-9_-]{3,180}$/.test(p.pedido)||
        !Object.prototype.hasOwnProperty.call(rotulos,p.situacao))||
      new Set(r.pedidos.map(p=>p.pedido)).size!==r.pedidos.length)throw Error();
   msg.textContent=r.pedidos.length?'Pedidos deste evento: '+r.pedidos.length:'Nenhum pedido encontrado neste evento.';
   out.append(...r.pedidos.map(p=>el('li',p.pedido+' · '+rotulos[p.situacao])));
  }catch(_){if(ativo())msg.textContent='Não foi possível consultar os pedidos deste evento.';}
  finally{if(ativo())b.disabled=false;}
 };
}
