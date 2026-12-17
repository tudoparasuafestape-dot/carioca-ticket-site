const assert = require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {chromium}=require('playwright');
const src=readFileSync('backoffice/eventos/index.html','utf8');
const root='https://cariocaticket.com.br';
const url=root+'/backoffice/eventos/';
const ids=['EVT-LAB-001','TIPO-LAB','LOTE-LAB'];
const token='FIXTURE-MASTER-LOCAL';
const success={sucesso:true,modo:'MASTER_SOMENTE_LEITURA_V1',eventoId:ids[0],compraHabilitada:false,vendasAbertas:false,
  tipo:{id:ids[1],nome:'Abadá',extra:token},lote:{id:ids[2],nome:'Lote único',precoBaseCentavos:5000},
  grade:{revisao:'fixture-v1',obrigatoria:true,tipoVestuario:'abada',tamanhos:['P','M','G','GG','XGG','XXGG'].map((t,i)=>({tamanho:t,limite:[75,200,300,300,75,75][i]}))},extra:token};
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CT_CHROMIUM?{executablePath:process.env.CT_CHROMIUM}:{})});
 let seen=[], unexpected=[];
 try {
  async function launch(opts={}){
   const cx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
   if(!opts.anon)await cx.addInitScript(({root,token})=>{
    if(location.origin===root)sessionStorage.setItem('CT_PORTAL_PRODUTOR_PROD_SESSION_V1',JSON.stringify({token}));
    const original=window.setTimeout;
    if(location.origin===root)window.setTimeout=(fn,n,...args)=>original(fn,n===30000?350:n,...args);
   },{root,token});
   await cx.route('**/*',async route=>{
    const req=route.request(), addr=req.url();
    if(addr===url)return route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:src});
    if(addr.startsWith(root+'/')&&req.method()==='GET')return route.fulfill({status:200,body:''});
    const path=new URL(addr);
    if(path.origin!=='https://script.google.com'||!path.pathname.endsWith('/exec')||req.method()!=='POST'){
     unexpected.push(addr);return route.abort();
    }
    const d=new URLSearchParams(req.postData()), method=d.get('metodo'), id=d.get('ctMinhaCariocaRequestId'), args=JSON.parse(d.get('argsJson'));
    assert.equal(d.get('ctMinhaCariocaAction'),'portalRpc');assert.equal(args[0],token);
    seen.push(method);
    let resultado, erro='';
    if(method==='ctEventoGovernancaMasterListarPROD'){
     if(opts.timeout&&seen.filter(x=>x===method).length===1)return route.fulfill({body:''});
     resultado={sucesso:true,autorizado:true,itens:[{eventoId:ids[0],eventoNome:'Fictício',riscoStatus:'APROVADO'}]};
    }else if(method==='ctMasterPreviaOfertaLeituraPROD'){
     assert.deepEqual(args,[token,...ids]);resultado=opts.mismatch?{...success,compraHabilitada:true}:opts.noSize?{...success,grade:{revisao:'fixture-v1',obrigatoria:false,tipoVestuario:'',tamanhos:[]}}:success;
     if(opts.denied){resultado=null;erro='CT_PREVIA_ADMIN_OBRIGATORIO';}
     if(opts.delayed)await new Promise(r=>setTimeout(r,300));
    }else{unexpected.push(method);return route.abort();}
    const env={ctMinhaCariocaPost:true,id,ok:!erro,resultado,erro};
    return route.fulfill({contentType:'text/html; charset=utf-8',body:'<script>window.top.postMessage('+JSON.stringify(env)+','+JSON.stringify(root)+')</script>'});
   });
   const page=await cx.newPage();
   await page.goto(url);
   return {cx,page};
  }
  async function preencher(page){
   await page.locator('#ctPreviaEvento').fill(ids[0]);await page.locator('#ctPreviaTipo').fill(ids[1]);await page.locator('#ctPreviaLote').fill(ids[2]);
   await page.getByRole('button',{name:'Prévia sem compra',exact:true}).click();
  }
  let f=await launch({anon:true});
  assert.equal(await f.page.getByRole('button',{name:'Prévia sem compra',exact:true}).count(),0);
  assert.equal(seen.length,0);await f.cx.close();
  f=await launch({timeout:true});
  await f.page.getByText(/não respondeu em 30 segundos/).waitFor();
  await preencher(f.page);
  await f.page.getByText(/Leitura concluída/).waitFor();
  const value=await f.page.locator('#ctPreviaResposta').inputValue();const read=JSON.parse(value);
  assert.equal(read.lote.precoBaseCentavos,5000);assert.equal(read.compraHabilitada,false);
  assert.equal(read.grade.tamanhos.length,6);assert.ok(!value.includes(token));
  await f.page.getByRole('button',{name:'Tentar novamente',exact:true}).click();
  await f.page.getByRole('button',{name:/Fictício/}).click();
  assert.equal(await f.page.locator('#ctPreviaEvento').inputValue(),ids[0]);
  assert.equal(await f.page.locator('#ctPreviaResposta').inputValue(),'');
  await f.cx.close();
  for(const key of ['denied','mismatch','noSize','delayed']){
   f=await launch({[key]:true});
   await preencher(f.page);
   if(key==='delayed'){
    await f.page.locator('#ctPreviaTipo').fill('TIPO-ALTERADO');
    await f.page.waitForTimeout(450);
   }else if(key==='noSize'){
    await f.page.getByText(/Leitura concluída/).waitFor();
    assert.equal(JSON.parse(await f.page.locator('#ctPreviaResposta').inputValue()).grade.obrigatoria,false);
   }else await f.page.getByText(/A prévia não pôde ser confirmada/).waitFor();
   if(key!=='noSize')assert.equal(await f.page.locator('#ctPreviaResposta').inputValue(),'');
   await f.cx.close();
  }
  assert.deepEqual(unexpected,[]);
  console.log('6 cenários em Chromium móvel, rede externa bloqueada; apenas RPC de leitura simulado.');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
