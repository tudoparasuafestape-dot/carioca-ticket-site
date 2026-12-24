'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),{chromium}=require('playwright');
const guard=require('./ct-qa-readonly-guard.cjs');
const origin='https://cariocaticket.com.br';
const manifest=require('../assets/event-cover-public.json');
const {coverSpec,selectOfficialCover,verifyOfficialCover}=require('./ct-qa-cover-contract.cjs');
const casos=[
 {lot:'BSW-ABADA',evento:'BSW Folia',face:5000,taxa:400,total:5400},
 {lot:'MAL-CAMISA',evento:'Bloco dos Malokas Ano 5',face:2500,taxa:200,total:2700}
];
const norm=s=>String(s).replace(/\s/g,'');
const brl=n=>norm((n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}));
async function prova(browser,ref,visita){
 const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,
  userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  serviceWorkers:'block',bypassCSP:false,extraHTTPHeaders:{'Cache-Control':'no-cache'}});
 const errors=[],quotes=[];
 let audit=null,capaBotaoMs=null,capaOficial=null,capaGap=null;
 try{
  // Trava 1 (Vega, PR #392): só as rotas públicas somente leitura da lista
  // explícita da guarda. Qualquer outra rota/método/host — pedido, Pix,
  // pagamento, reserva, telemetria, escrita — aborta, vira violação e o
  // teste falha no fim. Nada passa em silêncio.
  audit=await guard.installGuard(ctx,'checkout');
  const p=await ctx.newPage();
  p.on('pageerror',e=>errors.push(String(e.message).slice(0,150)));
  function quoteResponse(n){
   const pending=p.waitForResponse(r=>{
    const u=new URL(r.url());
    return u.origin===origin&&u.pathname==='/quote'&&r.request().method()==='GET'&&u.searchParams.get('lot')===ref.lot&&u.searchParams.get('qtd')===String(n);
   },{timeout:25000});
   pending.catch(()=>{}); // navigation failure must not create unhandled rejection
   return pending;
  }
  async function validar(res,n,t0){
   assert.equal(res.status(),200);
   const q=await res.json();
   assert.equal(q.lot,ref.lot);
   assert.equal(q.qtd,n);
   assert.equal(q.face_centavos,ref.face*n);
   assert.equal(q.taxa_centavos,ref.taxa*n);
   assert.equal(q.total_centavos,ref.total*n);
   assert.equal(q.em_janela,true);
   assert.equal(q.disponibilidade_status,'aberto');
   assert.equal(q.mapa_obrigatorio,false);
   assert.ok(!q.error&&!q.cupom_erro,'Cotação recusada');
   const limite=Date.now()+5000;
   while(norm(await p.locator('#val-total').innerText())!==brl(ref.total*n)){
    if(Date.now()>=limite)throw new Error('Total visual não recebeu cotação');
    await new Promise(r=>setTimeout(r,40));
   }
   for(const [sel,val] of [['#val-face',ref.face*n],['#val-taxa',ref.taxa*n],['#val-total',ref.total*n]])
    assert.equal(norm(await p.locator(sel).innerText()),brl(val),sel);
   assert.equal((await p.locator('#qtd').innerText()).trim(),String(n));
   await p.locator('#loading').waitFor({state:'hidden',timeout:5000});
   assert.ok(await p.locator('#etapa-compra').isVisible());
   assert.ok(await p.locator('#etapa-pix').isHidden());
   assert.ok(await p.locator('#etapa-ingresso').isHidden());
   assert.ok(await p.locator('#pagar').isEnabled());
   assert.ok(norm(await p.locator('#pagar').innerText()).includes(brl(ref.total*n)),'Botão não acompanha o total');
   quotes.push({qtd:n,face:q.face_centavos,taxa:q.taxa_centavos,total:q.total_centavos,ms:Date.now()-t0,http:res.status(),aberto:q.em_janela});
  }
  let t=Date.now(),wait=quoteResponse(1);
  // Trava 2 (Vega, PR #392): a métrica começa na navegação e só fecha com a
  // capa do checkout visível + botão principal (#pagar) acionável.
  const nav=await p.goto(origin+'/checkout?lot='+encodeURIComponent(ref.lot),{waitUntil:'domcontentloaded',timeout:20000});
  assert.equal(nav.status(),200);
  await validar(await wait,1,t);
  // The old Pages #checkoutCoverImage id is not the contract of the migrated
  // host. Verify the event's actual image URL, geometry, and bytes individually.
  try{
   const spec=coverSpec(ref.lot,manifest),clock=guard.deadline(t,20000,Date.now);
   const chosen=await selectOfficialCover(p,spec,clock);
   capaBotaoMs=await guard.waitCoverAndActionable({cover:chosen.locator,button:p.locator('#pagar'),startedAt:t,budgetMs:20000,label:'checkout '+ref.lot});
   assert.ok(capaBotaoMs<=20000,'Capa visível + botão acionável fora de 20 s: '+capaBotaoMs);
   capaOficial=await verifyOfficialCover(audit,chosen.locator,spec,chosen.image);
  }catch(e){capaGap=String(e.message);}
  // Quote quantity cases are separate read-only evidence. Preserve all 8
  // authorized assertions even when visual completeness fails; never pay.
  assert.equal((await p.locator('#ev-nome').innerText()).trim(),ref.evento);
  assert.equal(await p.locator('#nome').inputValue(),'');
  assert.equal(await p.locator('#email').inputValue(),'');
  assert.equal(await p.locator('#cpf').inputValue(),'');
  if(visita===1){
   t=Date.now();wait=quoteResponse(2);await p.locator('#mais').click();await validar(await wait,2,t);
   t=Date.now();wait=quoteResponse(1);await p.locator('#menos').click();await validar(await wait,1,t);
  }
  guard.assertSafe(audit);
  if(capaGap)throw new Error('Cotação e capa separadas: '+capaGap);
  console.log('CHECKOUT COTAÇÃO REAL '+JSON.stringify({evento:ref.evento,lot:ref.lot,visita,quotes,capaBotaoMs,capaOficial,audit}));
 }catch(e){console.error('CHECKOUT GAP '+JSON.stringify({evento:ref.evento,visita,quotes,capaBotaoMs,capaOficial,capaGap,audit,errors,erro:e.message}));throw e;}
 finally{await ctx.close();}
}
(async()=>{const b=await chromium.launch({headless:true,args:['--no-sandbox']});const failures=[];
 try{for(const ref of casos)for(let i=1;i<=2;i++)try{await prova(b,ref,i)}catch(e){failures.push(ref.lot+' '+i+' '+e.message);}
 assert.deepEqual(failures,[],'Uma ou mais cotações não homologadas');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
