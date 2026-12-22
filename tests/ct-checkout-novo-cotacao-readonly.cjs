'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),{chromium}=require('playwright');
const origin='https://cariocaticket.com.br';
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
 const proibidas=[],allowedWrites=[],errors=[],quotes=[];
 // Positive allowlist: no payment, order, customer-data or reservation route,
 // including GET requests to order endpoints; all writes and external hosts blocked.
 const apiRead=new Set(['/checkout','/catalog','/quote','/mapa','/auth/sessao','/config','/capa-bsw-folia.jpg','/capa-malokas.jpg','/manifest.webmanifest','/favicon.ico']);
 try{
  await ctx.route('**/*',r=>{
   const req=r.request(),u=new URL(req.url()),method=req.method();
   if(/^\/(orders(?:\/|$)|card-session(?:\/|$)|pix(?:\/|$)|payments?(?:\/|$)|reservations?(?:\/|$))/i.test(u.pathname)){
    proibidas.push(method+' '+u.pathname);return r.abort();
   }
   if(u.origin!==origin||!['GET','HEAD'].includes(method))return r.abort();
   if(!apiRead.has(u.pathname)&&!u.pathname.startsWith('/assets/'))return r.abort();
   if(!['GET','HEAD'].includes(method))allowedWrites.push(method+' '+u.pathname);
   return r.continue();
  });
  const p=await ctx.newPage();
  p.on('pageerror',e=>errors.push(String(e.message).slice(0,150)));
  function quoteResponse(n){
   return p.waitForResponse(r=>{
    const u=new URL(r.url());
    return u.origin===origin&&u.pathname==='/quote'&&r.request().method()==='GET'&&u.searchParams.get('lot')===ref.lot&&u.searchParams.get('qtd')===String(n);
   },{timeout:25000});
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
  const nav=await p.goto(origin+'/checkout?lot='+encodeURIComponent(ref.lot)+'&qa='+crypto.randomUUID(),{waitUntil:'domcontentloaded',timeout:20000});
  assert.equal(nav.status(),200);
  await validar(await wait,1,t);
  assert.equal((await p.locator('#ev-nome').innerText()).trim(),ref.evento);
  assert.equal(await p.locator('#nome').inputValue(),'');
  assert.equal(await p.locator('#email').inputValue(),'');
  assert.equal(await p.locator('#cpf').inputValue(),'');
  if(visita===1){
   t=Date.now();wait=quoteResponse(2);await p.locator('#mais').click();await validar(await wait,2,t);
   t=Date.now();wait=quoteResponse(1);await p.locator('#menos').click();await validar(await wait,1,t);
  }
  assert.deepEqual(proibidas,[],'Tentativa de acionar rota de pedido/pagamento');
  assert.deepEqual(allowedWrites,[]);
  console.log('CHECKOUT COTAÇÃO REAL '+JSON.stringify({evento:ref.evento,lot:ref.lot,visita,quotes,rotaProibida:proibidas.length,escritas:allowedWrites.length}));
 }catch(e){console.error('CHECKOUT GAP '+JSON.stringify({evento:ref.evento,visita,quotes,proibidas,errors,erro:e.message}));throw e;}
 finally{await ctx.close();}
}
(async()=>{const b=await chromium.launch({headless:true,args:['--no-sandbox']});const failures=[];
 try{for(const ref of casos)for(let i=1;i<=2;i++)try{await prova(b,ref,i)}catch(e){failures.push(ref.lot+' '+i+' '+e.message);}
 assert.deepEqual(failures,[],'Uma ou mais cotações não homologadas');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
