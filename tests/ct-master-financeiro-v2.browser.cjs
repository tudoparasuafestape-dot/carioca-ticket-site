'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{chromium}=require('playwright');
const root=process.env.CT_SITE_ROOT||process.cwd();
const pageHtml=fs.readFileSync(path.resolve(root,'backoffice/eventos/index.html'),'utf8');
const asset=fs.readFileSync(path.resolve(root,'assets/ct-master-financeiro-v2.js'),'utf8');
const host='https://ct-integracao.test';
const evt='EVT-CANDIDATO-ALFA',prod='PROD-CANDIDATO-ALFA', actor='master-local', digest='d'.repeat(64), rev='CONFERENCIA-'+digest;
test('Backoffice oficial: confirma autorização, lida com revogação e descarta escopo que mudou',async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
 const cx=await browser.newContext({viewport:{width:400,height:850},serviceWorkers:'block'});
 try{
  const page=await cx.newPage(),calls=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
  let state='CONFERIDA';
  await cx.route('**/*',async r=>{
   const url=new URL(r.request().url());
   if(url.origin===host){
    if(url.pathname==='/backoffice/eventos/')return r.fulfill({body:pageHtml,contentType:'text/html'});
    if(url.pathname==='/assets/ct-master-financeiro-v2.js')return r.fulfill({body:asset,contentType:'application/javascript'});
    return r.fulfill({status:404,body:''});
   }
   if(url.origin!=='https://script.google.com'||r.request().method()!=='POST')return r.abort();
   const p=new URLSearchParams(r.request().postData()), met=p.get('metodo'), args=JSON.parse(p.get('argsJson'));
   assert.equal(args[0],actor);assert.equal(p.get('ctMinhaCariocaAction'),'portalRpc');
   let res={ok:false};
   if(met==='ctEventoGovernancaMasterListarPROD')res={sucesso:true,autorizado:true,itens:[
      {eventoId:evt,produtorId:prod,eventoNome:'Evento Alfa',riscoStatus:'APROVADO'},
      {eventoId:'EVT-CANDIDATO-BETA',produtorId:'PROD-CANDIDATO-BETA',eventoNome:'Evento Beta',riscoStatus:'APROVADO'}]};
   else {
    calls.push([met,args[1]]);
    assert.equal(args.length,2);
    if(args[1].evento===evt&&args[1].produtor===prod){
     if(met==='ctFinPortalV2MasterConsultarPROD')res={ok:true,evento:evt,produtor:prod,titular:'Titular de ensaio',estado:state,revisao:rev,digestResumo:digest,...(state==='LIBERADA'?{permissao:'EXIBICAO-MODELO-123'}:{})};
     if(met==='ctFinPortalV2MasterDecidirPROD'&&args[1].confirmarExibicao===true&&args[1].revisao===rev&&state==='CONFERIDA'){
      assert.equal(args[1].digestResumo,digest);state='LIBERADA';res={ok:true,codigo:'EXIBICAO_AUTORIZADA'};
     }else if(met==='ctFinPortalV2MasterDecidirPROD'&&args[1].janelaAlvo==='EXIBICAO-MODELO-123'&&state==='LIBERADA'){
      state='CONFERIDA';res={ok:true,codigo:'EXIBICAO_REVOGADA'};
     }
    }
   }
   const msg=JSON.stringify({ctMinhaCariocaPost:true,id:p.get('ctMinhaCariocaRequestId'),ok:true,resultado:res}).replaceAll('<','\\u003c');
   return r.fulfill({body:`<script>parent.postMessage(${msg},'${host}')</script>`,contentType:'text/html'});
  });
  await page.addInitScript(({actor,host})=>{if(location.origin===host)sessionStorage.setItem('CT_PORTAL_PRODUTOR_PROD_SESSION_V1',JSON.stringify({token:actor}));},{actor,host});
  await page.goto(host+'/backoffice/eventos/');
  await page.getByRole('button',{name:/Evento Alfa/}).click();
  const consult=page.getByRole('button',{name:'Consultar revisão'});
  assert.equal(calls.length,0);
  await consult.click();
  const auth=page.getByRole('button',{name:'Autorizar exibição',exact:true});
  await auth.waitFor();assert.equal(await auth.isEnabled(),false);
  await page.getByRole('checkbox').check();await auth.click();
  await page.getByText(/Exibição autorizada por 15 minutos/).waitFor();
  await consult.click();await page.getByRole('checkbox').check();
  await page.getByRole('button',{name:'Revogar exibição',exact:true}).click();
  await page.getByText(/Exibição revogada para novas consultas/).waitFor();
  await page.getByRole('button',{name:/Evento Beta/}).click();await consult.click();
  await page.getByText('Revisão indisponível.',{exact:true}).waitFor();
  assert.equal(await page.getByRole('checkbox').count(),0);
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
