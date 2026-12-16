'use strict';
const {chromium}=require('playwright'), assert=require('node:assert/strict');
const origin='https://cariocaticket.com.br',EVT='EVT-14022027-BLOCO-MALOKAS-ANO-5-6C9170AC';
const labels=['Camisa','Camisa + Pescador','Camisa + Pescador + Stanley'];
const sizes=['','P','M','G','GG'];
const bypass=()=>('q'+Date.now()+'-'+Math.random().toString(36).slice(2));
const endpoints = new Set(['https://script.google.com/macros/s/AKfycbz28keO65PIIElB8dWMBt8nnEBw9CzBxWnc6nOhAKKGNDkMZnYbWjrhTtr_v-lEI2IAJA/exec','https://script.google.com/macros/s/AKfycbyhx6mnGJMsgpGmx-C1r6ZUXbrE66-X6Rkusp1ulVOGcDfJfIs-jgysWp1PfkqB1UC3hg/exec']);
const reads=new Set(['ctCheckoutPublicoCarregarEventoPROD','ctPoliticaComercialPreviewPublicoPROD']);
(async()=>{const browser=await chromium.launch({executablePath:process.env.CT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});
try{
 const results=[];
 for(const route of ['/checkout/','/checkout-v2/']){
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const blocked=[], logs=[]; await context.routeWebSocket('**/*',s=>s.close()); await context.route('**/*',rp=>{
   const q=rp.request(),u=new URL(q.url()); const m=q.method();
   if(m==='GET'||m==='HEAD'){
    if(u.origin===origin||u.hostname==='script.google.com'||u.hostname.endsWith('.googleusercontent.com')||u.hostname==='fonts.googleapis.com'||u.hostname==='fonts.gstatic.com')return rp.continue();
   }
   if(m==='POST'&&endpoints.has(u.href)){
    const method=new URLSearchParams(q.postData()||'').get('metodo');
    if(reads.has(method)){ logs.push(method);return rp.continue();}
    blocked.push(method);
   }
   return rp.abort('blockedbyclient');
  });
  const page=await context.newPage(); const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(45000);
  await page.goto(origin+route+'?evento='+EVT+'&qa='+bypass(),{waitUntil:'domcontentloaded',timeout:60000});
  for(const name of labels){
   await page.locator('#typeSelect').selectOption({label:name});
   const lots=await page.locator('#lotSelect option').evaluateAll(els=>els.slice(1).map(e=>({label:e.textContent,value:e.value})));
   assert.equal(lots.length,1);assert(lots[0].label.startsWith(name+' — 1º lote'));
   await page.locator('#lotSelect').selectOption(lots[0].value);
   await page.locator('#ctGradeUnidade-1').waitFor();assert.deepEqual(await page.locator('#ctGradeUnidade-1 option').evaluateAll(els=>els.map(e=>e.value)),sizes);
   await page.getByText(new RegExp('R\\$\\s*'+({Camisa:27,'Camisa + Pescador':54,'Camisa + Pescador + Stanley':108}[name])+',00')).first().waitFor({state:'visible',timeout:36000});
   await page.locator('#payButton').evaluate(e=>e.click());
   await page.getByText('Escolha o tamanho da camisa para cada unidade antes de continuar.',{exact:true}).waitFor();
   await page.locator('#modalOk').evaluate(e=>e.click());
   await page.locator('#ctGradeUnidade-1').selectOption('P');
   assert.match(await page.locator('#ctGradeResumo').textContent(),/P$/);
  }
  await page.locator('#quantity').fill('2');await page.locator('#ctGradeUnidade-2').selectOption('GG');
  assert.match(await page.locator('#ctGradeResumo').textContent(),/P · GG$/);
  await page.locator('#quantity').fill('1');
  await page.getByText(/R\$\s*108,00/).first().waitFor({state:'visible'});
  const image=await page.locator('#checkoutCoverImage').evaluate(e=>{const b=e.getBoundingClientRect();return [e.naturalWidth,getComputedStyle(e).objectFit,b.width/b.height]});assert.equal(image[0],1024);assert.equal(image[1],'cover');assert(Math.abs(image[2]-.8)<.02);
  assert(!blocked.some(x=>x&&/Iniciar|Criar|Pagamento/i.test(x)),JSON.stringify(blocked));
  assert.deepEqual(errors,[]);results.push({route,labels,sizes:sizes.slice(1),semTamanho:'bloqueado sem chamada',duasUnidades:'P · GG',cover:image,taxa:'R$ 8 em R$ 100',rpcLeituras:logs});
  await context.close();
 }
 console.log(JSON.stringify(results));
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
