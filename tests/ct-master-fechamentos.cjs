const {chromium}=require('playwright'), assert=require('node:assert/strict'), fs=require('node:fs');
const html=fs.readFileSync(__dirname+'/../backoffice/eventos/index.html','utf8');
const markup=html.match(/<details id="ctMasterFechamentos"[\s\S]*?<\/details>/)[0];
const js=html.slice(html.indexOf("const fmBox=$('ctMasterFechamentos')"),html.indexOf('function toast(t)'));
const mock=`
const STORAGE='local', state={session:{token:'tok'}}, readSession=()=>state.session, $=id=>document.getElementById(id);
let r=null, l=null, calls=[];
const rev=x=>'CONFERENCIA-'+x.repeat(64);
const opc=[{evento:'EVT-EVENTO-REAL',produtor:'PROD-PRODUTOR-REAL',nome:'Evento real'}];
function rpc(m,[t,q]){
 if(m!=='ctFechamentosMasterPROD'||t!=='tok')return {ok:false};
 calls.push(q);
 if(q.acao==='OPCOES')return {ok:true,itens:opc};
 if(q.acao==='REGISTRAR')r={...q,estado:'REGISTRADO',operador:'USR-MASTER-TST',em:Date.now(),revisao:rev('a')};
 if(q.acao==='LIBERAR')l=r={...r,estado:'LIBERADO',revisao:rev('b'),registradoEm:r.em,registradoPor:r.operador};
 return {ok:true,modo:q.modo,registro:r,liberado:l,comprovante:q.acao==='LER'?null:r?.revisao,
  prova:{fila:{fechamentoOficial:l?.valores},avisos:[{tipo:l?'LIQUIDO_CONCILIADO_REGISTRADO':'SEM_FECHAMENTO_OFICIAL'}],
    carteira:l?.valores,total:{produtores:[{metricas:{confirmados:{total:l?.valores.confirmados},cancelados:{total:l?.valores.cancelados}}}]}}};
}
`;
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.CT_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
  const p=await b.newPage({viewport:{width:390,height:800}});p.setDefaultTimeout(4000);
  let net=0;
  await p.route('**/*',r=>r.request().url()==='http://localhost:42121/'?
    r.fulfill({contentType:'text/html;charset=utf-8',body:markup+'<script>'+mock+'\n'+js+'</script>'}):
    (net++,r.abort()));
  await p.goto('http://localhost:42121/');
  await p.getByText('Fechamentos oficiais por evento',{exact:true}).click();
  await p.locator('#ctFmModo').selectOption('TESTE');
  await p.getByText('Prévia isolada · TESTE · fora das consultas reais').waitFor();
  await p.getByLabel('Ato',{exact:true}).fill('FECHAMENTO-TESTE-001');
  await p.getByLabel('Referência do documento').fill('Documento fictício, sem vendas');
  await p.getByLabel('Revisão na fonte').fill('R1');
  await p.getByLabel('Ingressos confirmados').fill('4');
  await p.getByLabel('Ingressos cancelados').fill('0');
  await p.getByLabel('Vendas brutas (R$)').fill('20,00');
  await p.getByLabel('Líquido conciliado (R$)').fill('18,13');
  await p.getByRole('button',{name:'Registrar para conferência'}).click();
  await p.getByText('Registro aguardando liberação').waitFor().catch(async e=>{console.log(await p.locator('#ctFmStatus').innerText(),await p.evaluate(()=>calls));throw e;});
  assert.equal((await p.evaluate(()=>calls.find(c=>c.acao==='REGISTRAR'))).valores.liquidoCentavos,1813);
  assert.equal((await p.evaluate(()=>calls.find(c=>c.acao==='REGISTRAR'))).valores.taxasCentavos,null);
  await p.getByRole('button',{name:'Liberar fechamento para consulta'}).click();
  await p.getByText('Confirme a revisão antes de liberar.').waitFor();
  assert.equal(await p.evaluate(()=>calls.some(c=>c.acao==='LIBERAR')),false);
  await p.locator('#ctFmConfirmo').check();await p.getByRole('button',{name:'Liberar fechamento para consulta'}).click();
  await p.getByText('Fechamento liberado para consulta',{exact:true}).waitFor();
  assert.match(await p.locator('#ctFmProva').innerText(),/4 confirmados · 0 cancelados/);
  assert.match(await p.locator('#ctFmProva').innerText(),/valor de repasse indisponível/);
  assert.equal(net,0);console.log('OK: formulário mobile, aceite, isolamento e ausência preservada.');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1;});
