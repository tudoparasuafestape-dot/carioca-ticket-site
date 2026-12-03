'use strict';
function criarCapaInline({ler, mostrar, ocultar, visivel, liberar, conferir}) {
  let generation=0, current=null, visibleUrl=null;
  function limpar() {
    generation++; current=null;
    if(visibleUrl) { liberar(visibleUrl); visibleUrl=null; }
    ocultar();
  }
  async function atualizar(eventId) {
    limpar();
    const ticket=generation;
    let x;
    try {x=await ler(eventId);} catch (_) {return 'indisponivel';}
    if(ticket!==generation || !visivel()) return 'indisponivel';
    if(x?.modo==='legado') return 'legado';
    if(x?.modo!=='institucional' || x?.eventoId!==eventId || x?.mime!=='image/png' ||
       typeof x?.imagem!=='string' || !x.imagem || x.imagem.length>5592408 ||
       x.imagem.length%4!==0 || !/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(x.imagem)) return 'indisponivel';
    visibleUrl=mostrar(x.imagem);
    if(!visibleUrl) return 'indisponivel';
    current=eventId;
    return 'institucional';
  }
  async function compartilhar(eventId) {
    if(current!==eventId || !visivel()) return null;
    const ticket=generation;
    let status;
    try { status=await conferir(eventId); } catch (_) { status=null; }
    if(ticket!==generation || current!==eventId || !visivel()) return null;
    if(status?.modo!=='institucional' || status.eventoId!==eventId) { limpar(); return null; }
    return 'https://cariocaticket.com.br/evento/?evento='+encodeURIComponent(eventId);
  }
  return {atualizar,limpar,compartilhar};
}
if (typeof module!=='undefined') module.exports={criarCapaInline};
else window.CTCoverInline={criarCapaInline};
