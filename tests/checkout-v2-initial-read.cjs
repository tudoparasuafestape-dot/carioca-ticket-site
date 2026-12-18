'use strict';
// Every request is intercepted; no order, Pix, reservation or live traffic.
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const {createFixtures,EVENT}=require('./fixtures/public-canary.cjs');
const host='https://cariocaticket.com.br';
let browser;
before(async()=>{browser=await chromium.launch({
  executablePath:process.env.CT_TEST_CHROMIUM_EXECUTABLE||undefined,
  headless:true,proxy:{server:'http://127.0.0.1:9',bypass:'<-loopback>'}
});});
after(async()=>{if(browser)await browser.close();});
async function fixture(checkoutPath,run){
  const entry=host+'/'+checkoutPath+'/?evento='+EVENT;
  const source=fs.readFileSync(checkoutPath+'/index.html','utf8');
  const app=source.match(/var APP(?:_PROD)?='([^']+)'/)[1];
  const ctx=await browser.newContext({offline:true,serviceWorkers:'block',viewport:{width:390,height:844}});
  const page=await ctx.newPage(), posts=[],other=[],errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await ctx.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(req.method()==='GET'&&req.url()===entry)return route.fulfill({contentType:'text/html',body:source});
    if(req.method()==='GET'&&url.origin===host&&/^\/assets\/[a-zA-Z0-9._/-]+$/.test(url.pathname)){
      const file=path.resolve('.'+url.pathname);
      if(file.startsWith(path.resolve('assets')+'/')&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});
    }
    if(req.method()==='POST'&&req.url()===app){
      const p=new URLSearchParams(req.postData());
      if(p.get('metodo')==='ctCheckoutPublicoCarregarEventoPROD'&&JSON.parse(p.get('argsJson'))[0]===EVENT){
        posts.push({route,id:p.get('ctMinhaCariocaRequestId')});return;
      }
      other.push(p.get('metodo'));
    }
    return route.abort();
  });
  const epoch=Date.parse('2027-01-01T10:00:00Z');
  await page.clock.install({time:new Date(epoch)});
  await page.clock.pauseAt(new Date(epoch+10000));
  const wait=async n=>{
    const deadline=Date.now()+5000;
    while(posts.length<n&&Date.now()<deadline)await new Promise(r=>setTimeout(r,10));
    assert.equal(posts.length,n);
  };
  const positive=async()=>await createFixtures({now:()=>page.evaluate(()=>Date.now())})
    .handlers['publicRpc:ctCheckoutPublicoCarregarEventoPROD']([EVENT]);
  const reply=async (i,{ok=true,body}={})=>{
    const p=posts[i];const data={ctMinhaCariocaPost:true,id:p.id,ok,resultado:body===undefined&&ok?await positive():body,erro:'Fixture de transporte'};
    await p.route.fulfill({contentType:'text/html',body:'<!doctype html><script>top.postMessage('+JSON.stringify(data)+','+JSON.stringify(host)+')</script>'});
  };
  const locked=async()=>assert.equal(await page.locator('#typeSelect').isEnabled(),false);
  const unlocked=async()=>{
    await page.getByRole('option',{name:'Individual',exact:true}).waitFor({state:'attached'});
    await page.clock.runFor(100);
    assert.equal(await page.locator('#typeSelect').isEnabled(),true);
  };
  const failed=()=>page.getByText(/^Não foi possível confirmar a disponibilidade agora/).first().waitFor({state:'visible'});
  try{
    await page.goto(entry,{waitUntil:'domcontentloaded'});await wait(1);
    await run({page,posts,wait,reply,locked,unlocked,failed,positive});
    assert.deepEqual(errors,[]);
    assert.deepEqual(other,[],'no campaign, quote, order, reservation, or payment sent');
  }finally{await ctx.close();}
}
for(const checkoutPath of ['checkout','checkout-v2']){
const verify=(name,run)=>test(checkoutPath+': '+name,()=>fixture(checkoutPath,run));
verify('bridge error retries automatically, same read only, keeps form locked until valid',async f=>{
  await f.reply(0,{ok:false});await f.wait(2);await f.locked();await f.reply(1);await f.unlocked();
});
verify('official temporary unavailability retries once; a second failure presents manual recovery',async f=>{
  const body={sucesso:false,codigo:'CT_CHECKOUT_PUBLICO_INDISPONIVEL'};
  await f.reply(0,{body});await f.wait(2);await f.locked();await f.reply(1,{body});await f.failed();
  await f.page.clock.runFor(45000);await f.wait(2);await f.locked();
});
verify('an early failure gives the second read more than 12 seconds without extending the 44-second cap',async f=>{
  await f.reply(0,{ok:false});await f.wait(2);await f.page.clock.runFor(17500);await f.locked();
  await f.reply(1);await f.unlocked();
});
verify('silent request gets one read retry and fails closed by the original 44-second cap',async f=>{
  await f.page.clock.runFor(32100);await f.wait(2);await f.locked();
  await f.page.clock.runFor(12000);await f.failed();await f.wait(2);await f.locked();
});
verify('authoritative closure never retries or exposes availability',async f=>{
  await f.reply(0,{body:{sucesso:false,codigo:'CT_CHECKOUT_PUBLICO_FECHADO'}});
  if(checkoutPath==='checkout-v2'){
    await f.page.getByText(/As vendas online deste evento ainda não estão disponíveis/).first().waitFor({state:'visible'});
    assert.equal(await f.page.locator('#salePanel').isVisible(),false);
  }else{await f.failed();await f.locked();}
  await f.page.clock.runFor(45000);await f.wait(1);
  assert.equal(await f.page.getByRole('option',{name:'Individual',exact:true}).count(),0);
});
verify('another event cannot unlock the checkout or trigger an automatic retry',async f=>{
  const good=await f.positive();good.evento.id='OUTRO-EVENTO';
  await f.reply(0,{body:good});await f.failed();
  await f.page.clock.runFor(45000);await f.wait(1);await f.locked();
});
}

test('checkout: focus and reconnect during first read do not queue a duplicate after an official response',()=>fixture('checkout',async f=>{
  await f.page.evaluate(()=>{
    for(let i=0;i<3;i++){
      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new Event('online'));
      document.dispatchEvent(new Event('visibilitychange'));
    }
  });
  await f.page.clock.runFor(8000);
  await f.wait(1);
  await f.reply(0);
  await f.unlocked();
  await f.page.clock.runFor(6000);
  await f.wait(1);
  await f.unlocked();
}));

test('checkout: foreground still refreshes after an official availability lease expires',()=>fixture('checkout',async f=>{
  const offer=await f.positive();
  offer.validUntil=new Date(Date.parse(offer.serverNow)+8500).toISOString();
  await f.reply(0,{body:offer});
  await f.unlocked();
  await f.page.clock.runFor(8750);
  await f.wait(2);
  await f.locked();
  await f.reply(1);
  await f.unlocked();
}));

test('checkout: focus while the one recovery read is pending does not schedule a third read',()=>fixture('checkout',async f=>{
  await f.reply(0,{ok:false});
  await f.wait(2);
  await f.page.evaluate(()=>{window.dispatchEvent(new Event('focus'));window.dispatchEvent(new Event('online'));});
  await f.page.clock.runFor(8200);
  await f.reply(1);
  await f.unlocked();
  await f.page.clock.runFor(6000);
  await f.wait(2);
  await f.unlocked();
}));

test('checkout: actual backend transient code retries a read; no order or payment',()=>fixture('checkout',async f=>{
  const body={sucesso:false,codigo:'CATALOGO_PUBLICO_TEMPORARIAMENTE_INDISPONIVEL',temporario:true};
  await f.reply(0,{body});await f.wait(2);await f.locked();await f.reply(1);await f.unlocked();
}));

test('checkout: a cache hit that cannot survive the measured delivery is reread, never used',()=>fixture('checkout',async f=>{
  await f.page.clock.runFor(9000);
  const body=await f.positive();
  body.cacheHit=true;
  body.temporalEvaluatedAt=new Date(Date.parse(body.serverNow)-113000).toISOString();
  body.validUntil=new Date(Date.parse(body.serverNow)+7000).toISOString();
  body.nextTransitionAt=new Date(Date.parse(body.serverNow)+10000000).toISOString();
  await f.reply(0,{body});await f.wait(2);await f.locked();
  assert.equal(await f.page.getByRole('option',{name:'Individual',exact:true}).count(),0);
  await f.reply(1);await f.unlocked();
}));

test('checkout: a genuine lot boundary is not mistaken for cache expiry',()=>fixture('checkout',async f=>{
  await f.page.clock.runFor(9000);
  const body=await f.positive();
  body.cacheHit=true;
  body.validUntil=new Date(Date.parse(body.serverNow)+7000).toISOString();
  body.nextTransitionAt=body.validUntil;
  await f.reply(0,{body});await f.failed();await f.wait(1);await f.locked();
}));
