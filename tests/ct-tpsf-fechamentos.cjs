const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('fs');
const html=fs.readFileSync(__dirname+'/../produtor-v2/index.html','utf8');
const area=html.match(/<section id="ctTpsfCarteira"[\s\S]*?<\/section>/)[0];
const impl=html.slice(html.indexOf('/* Somente leitura. Reaproveita o catálogo'),html.indexOf('function preencherEventos()',html.indexOf('/* Somente leitura. Reaproveita o catálogo')));
const before=`
var el={eventSelect:document.getElementById('eventSelect')}, STORAGE_KEY='fixture';
var base={id:'PROD-5629FCCDC640437AA0E56DBDDDB2F1F6',eventos:[
 {id:'EVT-A',nome:'Oficial A',data:'01/10/2026',status:'ATIVO'},
 {id:'EVT-B',nome:'Oficial B',data:'02/10/2026',status:'ATIVO'},
 {id:'EVT-C',nome:'Pendente',data:'03/10/2026',status:'ENCERRADO'},
 {id:'EVT-D',nome:'Sem cancelados no registro',data:'04/10/2026',status:'ENCERRADO'},
 {id:'EVT-TESTE',nome:'[TESTE INTERNO] Invisível',data:'05/10/2026',status:'ATIVO'},
 {id:'EVT-B',nome:'Duplicado',data:'02/10/2026',status:'ATIVO'},
 {id:'EVT-FORA',nome:'Evento alheio',produtorId:'PROD-OUTRO',data:'05/10/2026',status:'ATIVO'}
]};
var state={token:'fixture',produtorAtual:base,eventoAtual:{id:'EVT-SELECIONADO'}};
var calls=[], delay=1, selecionados=0, liberado=false;
function ctV2CatalogoPendente(){return false;}
function lerSessao(){return {token:state.token};}
function trocarEvento(){selecionados++;}
var google={script:{run:{withSuccessHandler:function(ok){return {withFailureHandler:function(){return {
 ctResumoVendasEventoPortalV2PROD:function(t,p,e){
  calls.push(e);
  if(t!=='fixture'||p!==base.id)throw Error('escopo');
  var r={ok:true,produtorId:p,eventoId:e,vendas:'EM_REVISAO'};
  if(e==='EVT-C'&&!liberado) {setTimeout(()=>ok(r),delay);return;}
  r.vendas='CONFERIDAS';r.detalhamento='TOTAL_APROVADO';
  r.fechamentoIngressos={origem:'FECHAMENTO_OFICIAL',ato:'FECHAMENTO-2026-'+e,
   revisao:'CONFERENCIA-'+'0'.repeat(64),confirmados:e==='EVT-A'?12:e==='EVT-B'?0:e==='EVT-C'?4:500};
  if(e!=='EVT-D')r.fechamentoIngressos.cancelados=e==='EVT-A'?0:3;
  setTimeout(()=>ok(r),delay);
 }
}}}}}}};
`;
(async()=>{
const b=await chromium.launch({headless:true,executablePath:process.env.CT_CHROMIUM || undefined,args:['--no-sandbox']});
try{
 const x=await b.newPage({viewport:{width:375,height:720}});
 x.on("pageerror",e=>console.error("pageerror",e.message));x.setDefaultTimeout(7000);
 await x.setContent('<select id="eventSelect"><option value="EVT-SELECIONADO">atual</option></select>'+area+'<script>'+before+impl+'\nctTpsfCarteiraSegura();</script>');
 await x.locator('#ctTpsfTitulo').click();
 const c=x.locator('#ctTpsfConsultar'), resumo=x.locator('#ctTpsfFechamentosResumo'), list=x.locator('#ctTpsfLista');
 const match=rx=>x.waitForFunction(([sel,src])=>RegExp(src).test(document.querySelector(sel).textContent),['#ctTpsfFechamentosResumo',rx.source]);
 await match(/Subtotal dos fechados: Confirmados: 12 · Cancelados: 3.*2 de 4/);
 assert.match(await list.innerText(),/Ato FECHAMENTO-2026-EVT-A/);
 assert.match(await list.innerText(),/Sem fechamento oficial liberado/);
 assert.match(await list.innerText(),/não informa as duas contagens/);
 assert.doesNotMatch(await list.innerText(),/Evento alheio|Invisível|Duplicado|500/);
 assert.deepEqual(await x.evaluate(()=>calls),['EVT-D','EVT-C','EVT-B','EVT-A']);
 await x.evaluate(()=>{liberado=true;});
 await c.click();await match(/Subtotal dos fechados: Confirmados: 16 · Cancelados: 6.*3 de 4/);
 await x.evaluate(()=>{liberado=false;});
 assert.equal(await x.evaluate(()=>selecionados),0);assert.equal(await x.locator('#eventSelect').inputValue(),'EVT-SELECIONADO');
 await x.locator('#ctTpsfStatus').selectOption('ATIVO');await x.locator('#ctTpsfInicio').fill('2026-10-02');
 await match(/Total do recorte: Confirmados: 0 · Cancelados: 3.*1 de 1/);
 await x.locator('#ctTpsfStatus').selectOption('ENCERRADO');await match(/Confirmados: — · Cancelados: —.*0 de 2/);
 await x.evaluate(()=>{delay=500;});await c.click();
 await x.locator('#ctTpsfStatus').selectOption('ATIVO');
 await x.waitForTimeout(650);assert.doesNotMatch(await resumo.innerText(),/0 de 2/);
 await x.evaluate(()=>{state.token='';state.produtorAtual=null;ctTpsfCarteiraSegura();});
 await x.waitForTimeout(700);assert.equal(await list.locator('li').count(),0);
 assert.equal(await x.locator('#ctTpsfCarteira').isVisible(),false);
 console.log('OK: soma seletiva; zero oficial; ausente/incompleto não somado; filtros; evento selecionado; resposta antiga e logout.');
}finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
