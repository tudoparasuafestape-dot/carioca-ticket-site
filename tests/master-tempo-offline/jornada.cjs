'use strict';
const {chromium,devices}=require('playwright'),assert=require('node:assert/strict');
const web='http://127.0.0.1:18111/';
const allowed=new Set([18111,18112,18113].map(p=>'http://127.0.0.1:'+p));
(async()=>{
 const b=await chromium.launch({headless:true});
 try{
 const ctx=await b.newContext({...devices['Pixel 7'],viewport:{width:390,height:844},serviceWorkers:'block'});
 let externas=0,post=0,nested=0;
 await ctx.route('**/*',async r=>{const q=r.request(),o=new URL(q.url()).origin;
  if(!allowed.has(o)){externas++;return r.abort();}
  if(o.endsWith(':18112')&&q.method()==='POST')post++;
  if(q.url().startsWith('http://127.0.0.1:18113/retorno'))nested++;
  return r.continue();
 });
 const page=await ctx.newPage();
 const consultar=page.getByRole('button',{name:'Consultar resumo'});
 await page.goto(web+'?modo=sem-sessao');await consultar.click();
 await page.getByText('Resumo indisponível para esta sessão. Nenhum valor foi exibido.').waitFor();
 assert.equal(post,0);assert.equal(await page.locator('#resumo').isVisible(),false);
 await page.goto(web+'?modo=lento');
 const t=Date.now();await consultar.click();
 await page.getByText('Consultando…').waitFor({timeout:2500});
 await page.getByText('Resumo conferido.',{exact:true}).waitFor({timeout:38000});
 assert(Date.now()-t>=20000);assert.equal(post,1);assert.equal(nested,1);
 assert.match(await page.locator('#vendas').textContent(),/81,00/);
 assert.match(await page.locator('#testes').textContent(),/22,00/);
 assert.equal(await page.locator('#repasse').textContent(),'Em revisão');
 assert.equal(await page.locator('#resumo').isVisible(),true);
 await page.getByText('O resumo foi ocultado por segurança. Consulte novamente se precisar.').waitFor({timeout:23000});
 assert.equal(await page.locator('#resumo').isVisible(),false);
 assert.equal(await page.locator('#vendas').textContent(),'');
 console.log('PASS: Android Chromium, resposta real de fixture após 21 s atravessou dois frames; valores fictícios sumiram 15 s após aparecer.');
 await page.goto(web+'?modo=sem-retorno');
 await page.clock.install();
 await Promise.all([page.waitForResponse(r=>r.url()==='http://127.0.0.1:18112/sem-retorno'),consultar.click()]);
 await page.getByText('Consultando…').waitFor({timeout:2500});
 await page.clock.fastForward(61000);
 await page.getByText('O servidor não respondeu a tempo. Nenhum valor foi exibido.').waitFor({timeout:5000});
 assert.equal(await page.locator('#resumo').isVisible(),false);assert.equal(post,2);assert.equal(nested,1);assert.equal(externas,0);
 console.log('PASS: sem sessão não envia; sem retorno termina sem dados; zero requisições externas.');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
