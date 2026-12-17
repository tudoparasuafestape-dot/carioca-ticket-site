'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict'), crypto=require('node:crypto');
const css='/conferencia/preflight/',origin='https://cariocaticket.com.br',root='conferencia/preflight/';
const e='EVT-TESTE-PREVIA',t='TIPO-TESTE',l='LOTE-TESTE',token='MASTER-FICTICIO';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+tV5sAAAAASUVORK5CYII=','base64');
const evt={id:e,nome:'Fictício',local:'Praça da Várzea',endereco:'Av. Afonso Olindense',cidade:'Recife',uf:'PE'};
let key=JSON.stringify(['praca da varzea','av afonso olindense','recife','pe']);
if(process.env.CT_GPS_JS){
 const vm=require('node:vm'),ctx={document:{addEventListener(){}}};ctx.window=ctx;
 vm.runInNewContext(fs.readFileSync(process.env.CT_GPS_JS,'utf8'),ctx);
 key=ctx.CTRideLocation.confirmed(evt,{latitude:-8.049417,longitude:-34.959194}).addressKey;
}
evt.dropoff={eventId:e,method:'confirmed',addressKey:key,latitude:-8.049417,longitude:-34.959194,label:'Praça da Várzea'};
const obj={modo:'MASTER_DOIS_CHECKOUTS_SEM_COMPRA_V1',compraHabilitada:false,vendasAbertas:false,autorizaPublicacao:false,evento:evt,
 oferta:{sucesso:true,compraHabilitada:false,vendasAbertas:false,eventoId:e,tipo:{id:t,nome:'Abadá'},lote:{id:l,nome:'Lote único',precoBaseCentavos:5000},
 grade:{revisao:'grade-teste',obrigatoria:true,tipoVestuario:'abada',tamanhos:['P','M','G','GG','XGG','XXGG'].map(tamanho=>({tamanho,limite:100}))}},
 cotacao:{source:'POLITICA_OFICIAL',degradado:false,revisao:'11',eventoId:e,tipoId:t,loteId:l,subtotalCents:5000,buyerFeeCents:400,totalCents:5400,renderResumo:{taxaCtPercentual:8,taxaCtTotal:4,taxaProdutor:0,taxaCtTipoCalculo:'PERCENTUAL',compradorPercentualTaxa:100,pagadorTaxa:'COMPRADOR'}},
 capa:{revision:'foto-teste',sha:crypto.createHash('sha256').update(png).digest('hex'),png:png.toString('base64')}};
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CT_CHROMIUM?{executablePath:process.env.CT_CHROMIUM}:{})});
 try{
  for(const scenario of ['anon','denied','ok']){
   const cx=await browser.newContext({viewport:{width:390,height:844}});
   if(scenario!=='anon')await cx.addInitScript(({o,t})=>{if(location.origin===o)sessionStorage.setItem('CT_PORTAL_PRODUTOR_PROD_SESSION_V1',JSON.stringify({token:t}));},{o:origin,t:token});
   let rpc=0, attempts=[];
   await cx.route('**/*',async route=>{
    const q=route.request(),u=new URL(q.url());
    if(u.origin===origin&&u.pathname.startsWith(css)&&q.method()==='GET'){
     const f=u.pathname.slice(css.length)||'index.html';
     if(!['index.html','master-preview.js','renderers.json','checkout.gz.b64','checkout-v2.gz.b64','home.gz.b64','evento.gz.b64','evento-v2.gz.b64'].includes(f)){attempts.push(u.pathname);return route.abort();}
     return route.fulfill({contentType:f.endsWith('.js')?'application/javascript':f.endsWith('.html')?'text/html; charset=utf-8':'text/plain; charset=utf-8',body:fs.readFileSync(root+f)});
    }
    if(u.origin==='https://script.google.com'&&q.method()==='POST'){
     rpc++;const body=new URLSearchParams(q.postData()),action=body.get('ctMinhaCariocaAction'); 
     assert.equal(action,'portalRpc');assert.equal(body.get('metodo'),'ctMasterPreviaDoisCheckoutsPROD');
     assert.deepEqual(JSON.parse(body.get('argsJson')),[token,e,t,l]);
     const out={ctMinhaCariocaPost:true,id:body.get('ctMinhaCariocaRequestId'),ok:scenario==='ok',
       resultado:scenario==='ok'?{...obj,emitidoEm:new Date().toISOString()}:null,erro:'CT_PREVIA_ADMIN_OBRIGATORIO'};
     return route.fulfill({contentType:'text/html; charset=utf-8',body:'<script>parent.postMessage('+JSON.stringify(out)+','+JSON.stringify(origin)+')</script>'});
    }
    attempts.push(q.method()+' '+u.origin+u.pathname);return route.abort();
   });
   const page=await cx.newPage();page.setDefaultTimeout(9000);
   page.on('pageerror',e=>console.error('page error:',String(e)));
   await page.goto(origin+css);
   if(scenario==='anon'){
    await page.getByText(/Entre no Portal/).waitFor();
    assert.equal(await page.locator('.views iframe').count(),0);assert.equal(rpc,0);
   }else{
    for(const [i,k] of ['event','ticket','lot'].entries())await page.locator('#'+k).fill([e,t,l][i]);
    await page.getByRole('button',{name:'Conferir cinco telas'}).click();
    if(scenario==='denied'){await page.getByText(/CT_PREVIA_ADMIN_OBRIGATORIO/).waitFor();assert.equal(await page.locator('.views iframe').count(),0);}
    else {
     await page.getByText(/Revise as cinco/).waitFor();
     const home=page.frameLocator('.views iframe').nth(0);
     const card=home.locator('article[data-event-id="'+e+'"] .catalog-photo img');
     await card.waitFor({state:'visible'});
     assert.equal(await card.evaluate(x=>!!x.naturalWidth&&x.currentSrc.startsWith('data:image/png')),true);
     assert.equal(await card.evaluate(x=>{const r=x.parentElement.getBoundingClientRect();return Math.abs(r.width/r.height-.8)<.02&&getComputedStyle(x).objectFit==='cover';}),true);
     for(const d of [1,2]){
      const frame=page.frameLocator('.views iframe').nth(d);
      const cover=frame.locator('#coverImage');
      await cover.waitFor({state:'visible'});
      assert.equal(await cover.evaluate(x=>!!x.naturalWidth&&x.currentSrc.startsWith('data:image/png')),true);
      const ratio=await cover.evaluate(x=>{const r=x.parentElement.getBoundingClientRect();return r.width/r.height;});
      assert.ok(Math.abs(ratio-.8)<.02);
      for(const [a,param] of [['map','destination'],['waze','ll']]){
       const link=frame.locator('#directions-'+a+'[href]');
       await link.waitFor({state:'attached'});
       assert.equal(new URL(await link.getAttribute('href')).searchParams.get(param),'-8.049417,-34.959194');
      }
      const uber=frame.locator('#directions-uber[href]');
      await uber.waitFor({state:'attached'});
      const destination=JSON.parse(new URL(await uber.getAttribute('href')).searchParams.get('drop[0]'));
      assert.deepEqual([destination.latitude,destination.longitude],[-8.049417,-34.959194]);
     }
     for(const n of [3,4]){
      const frame=page.frameLocator('.views iframe').nth(n);
      await frame.locator('#typeSelect').selectOption(t);await frame.locator('#lotSelect').selectOption(l);
      await frame.locator('#summaryPrice').filter({hasText:/54,00/}).waitFor({timeout:5000});
      assert.deepEqual(await frame.locator('#ctGradeUnidade-1').evaluate(x=>[x.required,x.validity.valueMissing]),[true,true]);
      await frame.locator('#ctGradeUnidade-1').selectOption('GG');
      assert.match(await frame.locator('#ctGradeResumo').innerText(),/GG/);
      assert.equal(await frame.locator('#payButton').isEnabled(),false);
      assert.equal(await frame.locator('#checkoutCoverImage').evaluate(x=>!!x.naturalWidth),true);
      assert.equal(await frame.locator('#checkoutCoverImage').evaluate(x=>{let r=x.parentElement.getBoundingClientRect();return Math.abs(r.width/r.height-.8)<.02;}),true);
      await frame.locator('#checkoutTransport summary').click();
      await frame.locator('#checkoutTransportMaps[href]').waitFor({state:'attached'});
      const maps=await frame.locator('#checkoutTransportMaps').getAttribute('href'),waze=await frame.locator('#checkoutTransportWaze').getAttribute('href'),uber=await frame.locator('#checkoutTransportUber').getAttribute('href');
      assert.equal(new URL(maps).searchParams.get('destination'),'-8.049417,-34.959194');
      assert.equal(new URL(waze).searchParams.get('ll'),'-8.049417,-34.959194');
      assert.equal(JSON.parse(new URL(uber).searchParams.get('drop[0]')).latitude,-8.049417);
     }
    }
    assert.equal(rpc,1);
   }
   assert.deepEqual(attempts,[]);await cx.close();
  }
  console.log('Prévia de 5 renderizadores; autenticação positiva e negativa; R$54, GPS, 4:5 e tamanho obrigatório; nenhuma saída de compra.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

