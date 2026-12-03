const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const src=fs.readFileSync(__dirname+'/../assets/ct-master-conferencia-leitura-v2.js','utf8');
const html=fs.readFileSync(__dirname+'/../backoffice/eventos/index.html','utf8');
const binding=html.slice(html.indexOf('function montarLeituraFinanceiraDoEvento('),html.indexOf("document.addEventListener('visibilitychange'",html.indexOf('function montarLeituraFinanceiraDoEvento(')));
function fixture(){
 const listeners={}, active={eventoId:'EVT-TESTE',produtorId:'PROD-TESTE',conferenciaFinanceiraLeituraAtiva:true};
 const state={selected:active,session:{token:'teste'}}, calls=[];
 const d={visibilityState:'visible',createElement:t=>node(t)};
 function node(t){return {t,ownerDocument:d,isConnected:true,dataset:{},children:[],textContent:'',
  append(...ns){this.children.push(...ns);},replaceChildren(){this.children=[];},setAttribute(){}};}
 const root=node('root');
 let token='teste', release;
 const ctx={document:d,state,$:()=>root,readSession:()=>({token}),rpc:(m,args)=>{calls.push([m,args]);return new Promise(r=>{release=r;});}};
 const mount=vm.runInNewContext(src+'\n'+binding+'\nmontarLeituraFinanceiraDoEvento',ctx);
 const get=()=>root.children[0].children[0].children;
 const answer=(value)=>release(value);
 return {mount,active,state,root,calls,get,answer,alterarToken:t=>{token=t;}};
}
const r={ok:true,revisao:'a'.repeat(64),pedidos:[{pedido:'PED-001',situacao:'CONCLUIDO',valor:22,email:'ficticio@example.invalid'}]};
test('sem sinal do servidor não monta ou consulta',()=>{const x=fixture();x.mount({...x.active,conferenciaFinanceiraLeituraAtiva:false});assert.equal(x.root.children.length,0);assert.equal(x.calls.length,0);});
test('só consulta por clique e renderiza código e status, sem valores',async()=>{
 const x=fixture();x.mount(x.active);assert.equal(x.calls.length,0);
 const ui=x.get(), req=ui[2].onclick();assert.deepEqual(JSON.parse(JSON.stringify(x.calls)),[['ctFinPortalV2MasterLerConferenciaPROD',['teste',{evento:'EVT-TESTE',produtor:'PROD-TESTE',acao:'LER_PEDIDOS',dados:null}]]]);
 x.answer(r);await req;assert.equal(ui[4].children[0].textContent,'PED-001 · Concluído');
});
for(const [name,change] of [['evento',x=>{x.state.selected={...x.active,eventoId:'EVT-NOVO'};}],['sessão',x=>x.alterarToken('novo')],['sinal',x=>{x.active.conferenciaFinanceiraLeituraAtiva=false;}]])
test('descarta resposta se mudou '+name,async()=>{const x=fixture();x.mount(x.active);const ui=x.get(), p=ui[2].onclick();change(x);x.answer(r);await p;assert.equal(ui[4].children.length,0);});
test('ignora resposta inválida',async()=>{const x=fixture();x.mount(x.active);const ui=x.get(), p=ui[2].onclick();x.answer({...r,pedidos:[{pedido:'PED-001',situacao:'<html>'}]});await p;assert.equal(ui[4].children.length,0);assert.match(ui[3].textContent,/Não foi possível/);});
test('RPC usa verificação de origem e iframe do financeiro',()=>{assert.match(html,/financeiro:[^,]+ctFinPortalV2MasterLerConferenciaPROD/);assert.match(html,/source===current\.frame\.contentWindow/);});
