const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(process.env.CT_FINANCEIRO_HTML || 'financeiro/index.html','utf8');
const js=[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(x=>x[1]).find(x=>x.includes('function renderEventOnlyFinance'));
const code=js.slice(js.indexOf('function renderPanel('),js.indexOf('async function simulate('));
const event='EVT-FICTICIO';
const legacy={sucesso:true, autenticado:true, autorizado:true,somenteLeitura:true,evento:{id:event,nome:'Evento de teste'},resumo:{receita:'R$ 54,00',receitaNumero:54,pagamentos:[],tipos:[]}};
async function render(stub){
 const obj=new Map(),calls=[],denials=[];
 function element(id){if(!obj.has(id)){const hidden=new Set(['hidden']);obj.set(id,{innerHTML:'',textContent:'',disabled:false,classList:{add:k=>hidden.add(k),remove:k=>hidden.delete(k),contains:k=>hidden.has(k)}});}return obj.get(id);}
 const c=vm.createContext({state:{session:{token:'sessao-ficticia'},eventId:event},document:{getElementById:element},gate:element('gate'),app:element('app'),updateWithdrawButton(){element('withdrawButton').disabled=true},esc:String,deny:s=>denials.push(s),toast:s=>denials.push(s),rpc:async(method,args)=>{calls.push(method);assert.deepEqual([...args],['sessao-ficticia',event]);return stub(method)}});
 vm.runInContext(code,c);await c.load();return {obj,element,calls,denials,c};
}
const panel='ctFinanceiroProdutorPainelPROD', read='ctFinanceiroEventoCarregarPROD', inactive='CT_CHECKOUT_PIX_PUBLICO_FINANCEIRO_NAO_ATIVO';
test('conta não ativa: abre receita conferida, mas sem saldo, histórico, saque ou repasse',async()=>{const r=await render(m=>{if(m===panel)throw Error(inactive);return legacy});assert.deepEqual(r.calls,[panel,read]);assert.equal(r.element('app').classList.contains('hidden'),false);assert.equal(r.element('revenue').textContent,'R$ 54,00');for(const id of ['received','receivable','asaasBalance','withdrawals','ctFees'])assert.equal(r.element(id).textContent,'Indisponível');assert.equal(r.c.state.panel.podeMovimentar,false);assert.equal(r.element('withdrawButton').disabled,true);assert.match(r.element('history').innerHTML,/indisponível/);});
test('sem vínculo ou erro diferente: não faz segunda consulta nem abre a tela',async()=>{const r=await render(()=>{throw Error('CT_FIN_REL_ACESSO_NEGADO_FINANCEIRO')});assert.deepEqual(r.calls,[panel]);assert.equal(r.element('app').classList.contains('hidden'),true);});
test('fallback exige sessão, vínculo, leitura e o mesmo evento',async()=>{for(const bad of [{autenticado:false},{autorizado:false},{somenteLeitura:false},{evento:{id:'EVT-OUTRO'}}]){const r=await render(m=>{if(m===panel)throw Error(inactive);return {...legacy,...bad}});assert.equal(r.element('app').classList.contains('hidden'),true);}});
test('consulta normal mantém painel e recebimento já existentes',async()=>{const r=await render(m=>m===panel?{sucesso:true,autorizado:true,evento:{id:event},podeMovimentar:true,resumo:{receitaConfirmada:'R$ 54,00',saldoContaAsaas:'R$ 38,00'}}:legacy);assert.deepEqual(r.calls,[panel,read]);assert.equal(r.element('asaasBalance').textContent,'R$ 38,00');assert.equal(r.c.state.panel.podeMovimentar,true);});
