'use strict';
// Preparação de homologação. Não montar no site oficial antes de integrar a rota privada.
function montarConferenciaFinanceiraMaster(host, escopo, api) {
 const doc=host.ownerDocument, el=(tag,t)=>{const n=doc.createElement(tag);if(t)n.textContent=t;return n;};
 const painel=el('section');painel.className='note';
 const title=el('h3','Conferência financeira do evento');
 const ajuda=el('p','Classificar e conferir não libera a exibição ao produtor nem autoriza repasse.');
 const msg=el('p');msg.setAttribute('role','status');
 const lista=el('div'), result=el('div');
 const botao=t=>{const b=el('button',t);b.type='button';b.className='btn';return b;};
 const carregar=botao('Carregar pedidos para conferência'), ver=botao('Consultar resumo para conferência');
 const conferirRegistro=botao('Verificar se a conferência foi registrada');
 painel.append(title,ajuda,msg,carregar,ver,conferirRegistro,lista,result);host.append(painel);
 const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
 let n=0,busy=false,seloIncerto=null;
 const atual=i=>i===n&&painel.isConnected&&api.mesmoEvento(escopo);
 const grupo=v=>v&&['pedidos','ingressos','brutoCentavos'].every(k=>Number.isSafeInteger(v[k])&&v[k]>=0);
 const moeda=v=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v/100);
 function ocupado(x){busy=x;carregar.disabled=x;ver.disabled=x;conferirRegistro.disabled=x;}
 async function chamar(acao,dados){return api.solicitar({...escopo,acao,dados});}
 const confirmacao=(r,estado,selo)=>r?.ok===true&&r.estado===estado&&
    /^CONFERENCIA-[a-f0-9]{64}$/.test(r.revisao||'')&&(!selo||r.revisao==='CONFERENCIA-'+selo);
 conferirRegistro.onclick=async()=>{
   if(busy)return;
   const i=++n;if(!atual(i))return;
   const selo=seloIncerto;
   lista.replaceChildren();result.replaceChildren();ocupado(true);
   msg.textContent='Verificando o registro…';
   try{
    const r=await chamar('RECUPERAR',{selo});if(!atual(i))return;
    if(confirmacao(r,'CONFERENCIA_RECUPERADA',selo)){
     seloIncerto=null;
     msg.textContent='Conferência já registrada. Nada foi gravado novamente e a exibição ao produtor permanece fechada.';
    }else msg.textContent='Não foi possível confirmar o registro. Nenhuma nova gravação foi feita nesta consulta.';
   }catch(_){if(atual(i))msg.textContent='Não foi possível consultar o registro. Tente verificar novamente.';}
   finally{if(atual(i))ocupado(false);}
 };

 async function iniciar(acao,alvo,render){
   if(busy)return;
   const i=++n;if(!atual(i))return;
   lista.replaceChildren();result.replaceChildren();ocupado(true);msg.textContent='Consultando…';
   try{
    const r=await chamar(acao,null);if(!atual(i))return;
    if(!r?.ok||!render(i,r,alvo))msg.textContent=acao==='PREVIA'
      ?'Resumo indisponível. Confira se todos os pedidos foram classificados.'
      :'Não foi possível consultar os pedidos deste evento.';
   }catch(_){if(atual(i))msg.textContent='Não foi possível consultar este evento.';}
   finally{if(atual(i))ocupado(false);}
 }
 carregar.onclick=()=>iniciar('LER_PEDIDOS',lista,(i,r,area)=>{
   const estados={CRIADO:'Criado',AGUARDANDO_PAGAMENTO:'Aguardando pagamento',PAGO:'Pago',PROCESSANDO:'Processando',CONCLUIDO:'Concluído',EXPIRADO:'Expirado'};
   if(!hex(r.revisao)||!Array.isArray(r.pedidos)||r.pedidos.length>400||
      r.pedidos.some(p=>!p||typeof p.pedido!=='string'||!/^[A-Za-z0-9_-]{3,180}$/.test(p.pedido)||
        !Object.prototype.hasOwnProperty.call(estados,p.situacao))||
      new Set(r.pedidos.map(p=>p.pedido)).size!==r.pedidos.length)return false;
   if(!r.pedidos.length){msg.textContent='Não há pedidos para conferir.';return true;}
   const fields=el('fieldset');fields.append(el('legend','Classificação por pedido'));
   const confirm=el('input');confirm.type='checkbox';
   const label=el('label');label.append(confirm,' Confirmo a classificação de todos os pedidos deste levantamento.');
   const gravar=botao('Registrar classificação');gravar.disabled=true;
   const selects=r.pedidos.map(p=>{
    const l=el('label'),s=el('select');
    l.append(el('span',p.pedido+' · '+estados[p.situacao]+' '),s);
    s.setAttribute('aria-label','Classificação de '+p.pedido);
    const opts=[['','Selecione']];
    if(p.situacao==='CONCLUIDO')opts.push(['vendas','Venda comercial'],['testes','Compra de teste']);
    if(p.situacao==='EXPIRADO')opts.push(['expirados','Pedido expirado']);
    for(const [value,t] of opts){const v=el('option',t);v.value=value;s.append(v);}
    fields.append(l,el('br'));return {pedido:p.pedido,s};
   });
   const libera=()=>{gravar.disabled=!confirm.checked||selects.some(x=>!x.s.value);};
   confirm.onchange=libera;selects.forEach(x=>{x.s.onchange=()=>{confirm.checked=false;libera();};});
   gravar.onclick=async()=>{
     if(busy||gravar.disabled||!confirm.checked||!atual(i))return;
     const dados={revisao:r.revisao,confirmar:true,itens:selects.map(x=>({pedido:x.pedido,classe:x.s.value}))};
     ocupado(true);area.replaceChildren();msg.textContent='Registrando classificação…';
     try{
      const out=await chamar('CLASSIFICAR',dados);if(!atual(i))return;
      msg.textContent=out?.ok===true&&out.estado==='REGISTRADA'&&out.revisao===r.revisao
        ?'Classificação registrada. Consulte o resumo para conferir.'
        :'Classificação não confirmada. Recarregue os pedidos antes de tentar novamente.';
     }catch(_){if(atual(i))msg.textContent='Classificação não confirmada. Recarregue os pedidos.';}
     finally{if(atual(i))ocupado(false);}
   };
   msg.textContent='Classifique cada pedido antes de registrar. Nenhum pedido vem previamente classificado.';
   area.append(fields,label,gravar);return true;
 });
 ver.onclick=()=>iniciar('PREVIA',result,(i,r,area)=>{
   const s=r.resumo;
   if(r.estado!=='PARA_CONFERENCIA'||!hex(r.selo)||!['vendas','testes','expirados'].every(k=>grupo(s?.[k]))||
      s.expirados.ingressos!==0||s.expirados.brutoCentavos!==0)return false;
   const itens=el('ul');
   itens.append(el('li','Vendas comerciais: '+moeda(s.vendas.brutoCentavos)+' · '+s.vendas.pedidos+' pedidos'),
     el('li','Compras de teste: '+moeda(s.testes.brutoCentavos)+' · '+s.testes.pedidos+' pedidos'),
     el('li','Pedidos expirados: '+s.expirados.pedidos));
   const box=el('input');box.type='checkbox';
   const label=el('label');label.append(box,' Confirmo esta revisão. A exibição ao produtor continua fechada.');
   const enviar=botao('Registrar conferência');enviar.disabled=true;
   box.onchange=()=>{enviar.disabled=!box.checked;};
   enviar.onclick=async()=>{
    if(busy||enviar.disabled||!box.checked||!atual(i))return;
    ocupado(true);area.replaceChildren();seloIncerto=r.selo;msg.textContent='Registrando conferência…';
    try{
     const out=await chamar('CONFERIR',{selo:r.selo,confirmar:true});if(!atual(i))return;
     if(confirmacao(out,'CONFERIDA_SEM_EXIBICAO',r.selo)){
      seloIncerto=null;
      msg.textContent='Conferência registrada. Exibição ao produtor permanece fechada.';
     }else msg.textContent='Resposta não confirmada. Verifique se a conferência foi registrada antes de reenviar.';
    }catch(_){if(atual(i))msg.textContent='Resposta não confirmada. Verifique se a conferência foi registrada antes de reenviar.';}
    finally{if(atual(i))ocupado(false);}
   };
   area.append(itens,label,enviar);msg.textContent='Prévia para conferência do Master.';return true;
 });
 return painel;
}
