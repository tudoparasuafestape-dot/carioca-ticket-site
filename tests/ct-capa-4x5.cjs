const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const guard=require('./ct-qa-readonly-guard.cjs');
const assets=path.join(__dirname,'../assets'), origin='https://cariocaticket.com.br';
const css='/assets/ct-event-cover-4x5-v1.css',js='/assets/ct-event-cover-focus-v1.js';
const malokas='/assets/event-covers/1002495545_15_40r2.jpg';
const horizontal='<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="800"><path d="M0 0h1800v800H0z" fill="#264f88"/><rect x="1150" y="120" width="500" height="560" fill="gold"/></svg>';
const html=`<meta name=viewport content="width=device-width,initial-scale=1"><link rel=stylesheet href="${css}"><script src="${js}"></script>
<body class="ct-home"><article class="catalog-card"><a class="catalog-photo" style="display:block;position:relative"><img id="card45" src="${malokas}"></a></article>
<div class="hero-grid"><div class="cover"><img id="coverImage" src="/teste-horizontal.svg"></div></div>
<div id="checkoutCover" style="width:145px"><img id="checkoutCoverImage" src="/teste-horizontal.svg"></div>
<script>CTEventCoverFocus.aplicar(document.getElementById('coverImage'),{x:75,y:24});CTEventCoverFocus.aplicar(document.getElementById('checkoutCoverImage'),{x:75,y:24});</script>`;
async function check(p,sel,expected){
 await p.locator(sel).scrollIntoViewIfNeeded();
 await p.waitForFunction(s=>{const x=document.querySelector(s);return x?.complete&&x.naturalWidth>0;},sel,{timeout:8000});
 const d=await p.locator(sel).evaluate(i=>{let f=i.getBoundingClientRect(),b=i.parentElement.getBoundingClientRect(),cs=getComputedStyle(i);return {
  w:f.width,h:f.height,bw:b.width,bh:b.height,fit:cs.objectFit,pos:cs.objectPosition,nw:i.naturalWidth,nh:i.naturalHeight,
  outline:i.parentElement.querySelector('.catalog-image-fallback')?.hidden??true};});
 assert.equal(d.fit,'cover');assert.ok(Math.abs(d.bw/d.bh-.8)<.012,JSON.stringify(d));
 assert.ok(Math.abs(d.w-d.bw)<3&&Math.abs(d.h-d.bh)<3,JSON.stringify(d));assert.equal(d.pos,expected.pos);
 assert.equal(d.outline,true);assert.deepEqual([d.nw,d.nh],expected.size);return d;
}
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.CT_CHROMIUM||undefined,args:['--no-sandbox']});
 const ctx=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 try{
  const live=process.argv.includes('--live'), fetchAsset=async p=>{
   // Trava 1 (Vega, PR #392): ctx.request não passa pelo route guard;
   // conferir a lista pública somente leitura antes de qualquer GET live.
   guard.assertAllowed('GET',origin+p);
   const r=await ctx.request.get(origin+p,{headers:{'Cache-Control':'no-cache'},maxRedirects:0});assert.equal(r.status(),200);return r.body();};
  const c=live?await fetchAsset(css):fs.readFileSync(path.join(assets,path.basename(css)));
  const j=live?await fetchAsset(js):fs.readFileSync(path.join(assets,path.basename(js)));
  const jpg=live?await fetchAsset(malokas):fs.readFileSync(process.env.CT_MALOKAS_JPEG);
  // A segunda arte é propositalmente uma capa paisagem de teste, sem evento cadastrado ou à venda.
  // Trava 1: a página é fixture local; qualquer rota fora do mapa local
  // (ou qualquer host externo) é violação registrada e falha o teste.
  const violacoes=[];
  await ctx.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.hostname==='localhost'&&u.port==='4045'){
    const map={'/':['text/html',html],[css]:['text/css',c],[js]:['text/javascript',j],[malokas]:['image/jpeg',jpg],'/teste-horizontal.svg':['image/svg+xml',horizontal]};
    const x=map[u.pathname];
    if(x&&r.request().method()==='GET')return r.fulfill({contentType:x[0],body:x[1]});
   }
   violacoes.push(r.request().method()+' '+r.request().url());
   return r.abort();
  });
  const p=await ctx.newPage();await p.goto('http://localhost:4045/');
  const a=await check(p,'#card45',{pos:'50% 50%',size:[1024,1280]});
  const d=await check(p,'#coverImage',{pos:'75% 24%',size:[1800,800]});
  const q=await check(p,'#checkoutCoverImage',{pos:'75% 24%',size:[1800,800]});
  guard.assertNoViolations(violacoes,'capa 4x5');
  console.log(JSON.stringify({viewport:'390 × 844',malokas:a,fixtureHorizontal:d,checkoutFixture:q,recurso:live?'CSS / JS / JPEG publicados':'fixture local'}));
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
