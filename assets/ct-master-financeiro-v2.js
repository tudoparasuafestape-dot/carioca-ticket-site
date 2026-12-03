'use strict';
// Componente do Backoffice. Transporte e sessão são fornecidos pelo Portal.
function montarExibicaoFinanceiraMaster(host, escopo, api) {
  const doc=host.ownerDocument;
  const el=(tag,text)=>{const x=doc.createElement(tag);if(text)x.textContent=text;return x;};
  const panel=el('section');panel.className='note';
  const heading=el('h3','Exibição do fechamento financeiro');
  const help=el('p','Este controle não publica vendas nem autoriza repasse.');
  const status=el('p');status.setAttribute('role','status');
  const controls=el('div');controls.className='actions';
  const refresh=el('button','Consultar revisão');refresh.type='button';refresh.className='btn';
  panel.append(heading,help,status,refresh,controls);host.append(panel);
  let seq=0;
  const same=n=>n===seq&&panel.isConnected&&api.mesmoEvento(escopo);
  const expected=r=>r?.ok===true&&r.evento===escopo.evento&&r.produtor===escopo.produtor;
  refresh.onclick=async()=>{
    const n=++seq;
    if(!same(n))return;
    controls.replaceChildren();refresh.disabled=true;
    status.textContent='Consultando a revisão…';
    try {
      const r=await api.consultar(escopo);
      if(!same(n))return;
      if(!expected(r)) {status.textContent='Revisão indisponível.';return;}
      if(r.estado!=='CONFERIDA'&&r.estado!=='LIBERADA'){status.textContent='Fechamento em revisão. Nada será exibido.';return;}
      if(!/^CONFERENCIA-[a-f0-9]{64}$/.test(r.revisao)||
         !/^[a-f0-9]{64}$/.test(r.digestResumo)||typeof r.titular!=='string'||!r.titular.trim()||r.titular.length>150||
         (r.estado==='LIBERADA'&&!/^EXIBICAO-[A-Z0-9_-]{6,150}$/.test(r.permissao))){
        status.textContent='Revisão indisponível.';return;
      }
      const open=r.estado==='LIBERADA';
      const title=el('p','Titular: '+r.titular+' · Revisão: '+r.revisao.slice(-12));
      const box=el('input');box.type='checkbox';
      const label=el('label');label.append(box,open?' Confirmo revogar a exibição deste resumo.':' Confirmo exibir esta revisão somente a este titular, por 15 minutos.');
      const action=el('button',open?'Revogar exibição':'Autorizar exibição');
      action.type='button';action.className='btn gold';action.disabled=true;
      status.textContent=open?'Resumo autorizado para exibição.':'Revisão conferida. Exibição ainda não autorizada.';
      box.onchange=()=>{action.disabled=!box.checked;};
      action.onclick=async()=>{
        if(!same(n)||!box.checked||action.disabled)return;
        action.disabled=true;box.disabled=true;refresh.disabled=true;
        try {
          const payload={...escopo,acao:open?'REVOGAR':'AUTORIZAR',idempotencia:api.novoPedido()};
          if(open)payload.janelaAlvo=r.permissao;
          else Object.assign(payload,{confirmarExibicao:true,revisao:r.revisao,digestResumo:r.digestResumo});
          const out=await api.operar(payload);
          if(!same(n))return;
          status.textContent=out?.ok===true&&out.codigo===(open?'EXIBICAO_REVOGADA':'EXIBICAO_AUTORIZADA')
            ? (open?'Exibição revogada para novas consultas.':'Exibição autorizada por 15 minutos, só para este titular.')
            : 'Não foi possível confirmar o resultado. Consulte a revisão antes de tentar novamente.';
        }catch(_){if(same(n))status.textContent='Não foi possível confirmar o resultado. Consulte a revisão antes de tentar novamente.';}
        finally{if(same(n)){controls.replaceChildren();refresh.disabled=false;}}
      };
      controls.append(title,label,action);
    } catch(_) {if(same(n))status.textContent='Revisão indisponível.';}
    finally{if(same(n))refresh.disabled=false;}
  };
  return panel;
}
