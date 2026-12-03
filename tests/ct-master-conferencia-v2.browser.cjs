'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),path=require('node:path'),{chromium}=require('playwright');
const opts={headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})};
const src=path.resolve(__dirname,'../assets/ct-master-conferencia-v2.js');
test('classificação e conferência de evento no celular não autorizam exibição',async()=>{
 const browser=await chromium.launch(opts);
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.setContent('<main id="app"></main>');
  await page.addScriptTag({path:src});
  await page.evaluate(()=>{
   window.calls=[];const h=document.querySelector('#app'),rev='a'.repeat(64);
   const get=(pedidos,ingressos,brutoCentavos)=>({pedidos,ingressos,brutoCentavos});
   const api={mesmoEvento:()=>true,solicitar:async req=>{
    window.calls.push(req);
    switch(req.acao){
     case 'LER_PEDIDOS':return {ok:true,revisao:rev,pedidos:[{pedido:'HML-001',situacao:'CONCLUIDO'},{pedido:'HML-002',situacao:'CONCLUIDO'},{pedido:'HML-003',situacao:'EXPIRADO'}]};
     case 'CLASSIFICAR':return {ok:true,estado:'REGISTRADA',revisao:rev};
     case 'PREVIA':return {ok:true,estado:'PARA_CONFERENCIA',selo:'b'.repeat(64),resumo:{vendas:get(1,2,2200),testes:get(1,1,2200),expirados:get(1,0,0)}};
     case 'CONFERIR':return {ok:true,estado:'CONFERIDA_SEM_EXIBICAO',revisao:'CONFERENCIA-'+req.dados.selo};
    }
   }};
   montarConferenciaFinanceiraMaster(h,{evento:'EVT-HML',produtor:'PROD-HML'},api);
  });
  a.equal((await page.evaluate(()=>window.calls)).length,0);
  await page.getByRole('button',{name:'Carregar pedidos para conferência'}).click();
  const save=page.getByRole('button',{name:'Registrar classificação'});
  a.equal(await save.isEnabled(),false);
  await page.getByRole('combobox',{name:'Classificação de HML-001'}).selectOption('vendas');
  await page.getByRole('combobox',{name:'Classificação de HML-002'}).selectOption('testes');
  await page.getByRole('combobox',{name:'Classificação de HML-003'}).selectOption('expirados');
  a.equal(await save.isEnabled(),false);await page.getByRole('checkbox').check();
  await save.click();await page.getByText('Classificação registrada. Consulte o resumo para conferir.').waitFor();
  await page.getByRole('button',{name:'Consultar resumo para conferência'}).click();
  await page.getByText(/Vendas comerciais:.*22,00/).waitFor();await page.getByText(/Compras de teste:.*22,00/).waitFor();
  const conf=page.getByRole('button',{name:'Registrar conferência'});
  a.equal(await conf.isEnabled(),false);await page.getByRole('checkbox').check();await conf.click();
  await page.getByText('Conferência registrada. Exibição ao produtor permanece fechada.').waitFor();
  const c=await page.evaluate(()=>window.calls);
  a.deepEqual(c.map(x=>x.acao),['LER_PEDIDOS','CLASSIFICAR','PREVIA','CONFERIR']);
  a.deepEqual(c[1].dados.itens.map(x=>x.classe),['vendas','testes','expirados']);
  a.deepEqual(c[3].dados,{selo:'b'.repeat(64),confirmar:true});
 }finally{await browser.close();}
});
test('resposta de evento anterior é descartada enquanto uma consulta está em trânsito',async()=>{
 const browser=await chromium.launch(opts);
 try{
  const page=await browser.newPage();await page.setContent('<main></main>');await page.addScriptTag({path:src});
  await page.evaluate(()=>{window.okEvento=true;window.ready=new Promise(r=>{window.aplica=r;});
   montarConferenciaFinanceiraMaster(document.querySelector('main'),{evento:'EVT-HML'},{
    mesmoEvento:()=>window.okEvento,solicitar:()=>window.ready
   });});
  await page.getByRole('button',{name:'Carregar pedidos para conferência'}).click();
  await page.evaluate(()=>{window.okEvento=false;window.aplica({ok:true,revisao:'a'.repeat(64),pedidos:[{pedido:'HML-001',situacao:'CONCLUIDO'}]});});
  a.equal(await page.getByRole('combobox').count(),0);
 }finally{await browser.close();}
});
test('no celular, reabrir recupera a primeira conferência após perda de resposta sem reenviar',async()=>{
 const browser=await chromium.launch(opts);
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await page.setContent('<main></main>');await page.addScriptTag({path:src});
  await page.evaluate(()=>{
   const host=document.querySelector('main'),selo='b'.repeat(64);
   let salvo=false;
   window.calls=[];
   const get=(pedidos,ingressos,brutoCentavos)=>({pedidos,ingressos,brutoCentavos});
   const api={mesmoEvento:()=>true,solicitar:async req=>{
    window.calls.push(req);
    if(req.acao==='PREVIA')return {ok:true,estado:'PARA_CONFERENCIA',selo,resumo:{vendas:get(1,2,2200),testes:get(1,1,2200),expirados:get(1,0,0)}};
    if(req.acao==='CONFERIR'){salvo=true;throw Error('resposta perdida');}
    if(req.acao==='RECUPERAR'&&salvo&&req.dados.selo===null)return {ok:true,estado:'CONFERENCIA_RECUPERADA',revisao:'CONFERENCIA-'+selo};
    return {ok:false};
   }};
   window.reabrir=()=>{host.replaceChildren();montarConferenciaFinanceiraMaster(host,{evento:'EVT-HML',produtor:'PROD-HML'},api);};
   window.reabrir();
  });
  await page.getByRole('button',{name:'Consultar resumo para conferência'}).click();
  await page.getByRole('checkbox').check();
  await page.getByRole('button',{name:'Registrar conferência'}).click();
  await page.getByText(/Resposta não confirmada/).waitFor();
  await page.evaluate(()=>window.reabrir());
  await page.getByRole('button',{name:'Verificar se a conferência foi registrada'}).click();
  await page.getByText(/Conferência já registrada.*permanece fechada/).waitFor();
  a.deepEqual((await page.evaluate(()=>window.calls)).map(x=>x.acao),['PREVIA','CONFERIR','RECUPERAR']);
  a.equal(await page.getByRole('button',{name:'Registrar conferência'}).count(),0);
 }finally{await browser.close();}
});
