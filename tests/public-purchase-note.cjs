'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'),vm=require('node:vm'),test=require('node:test');
const root=process.env.CT_COPY_ROOT||'.';
const read=p=>fs.readFileSync(root+'/'+p,'utf8');
const phrase='Garanta seu ingresso com segurança pela Carioca Ticket.';
function card(desc,options={}){
 const script=read('assets/public-event-catalog.js');
 const start=script.indexOf("    function withoutPurchaseNote(value)"),end=script.indexOf("    function validTemporal(event)",start);
 function el(tag){
  return {tag,children:[],dataset:{},attrs:{},className:'',classList:{add(){}},appendChild(n){this.children.push(n)},append(...nodes){this.children.push(...nodes)},setAttribute(k,v){this.attrs[k]=v}};
 }
 const context={document:{createElement:el,documentElement:{lang:'pt-BR'}},window:{CTAdvanceSales:{closed:()=>!!options.closed,message:'Evento encerrado'}},I:null,tr:(key,v)=>v,location:{origin:'https://fixture.invalid'},URL,grid:{dataset:{}},coverOfficial:{id:'M'}};
 vm.runInNewContext(script.slice(start,end),context);
 const tree=context.card({id:'B',nome:'BSW fictício',visual:{descricaoCurta:desc},...(options.editorial?{editorial:{versao:1}}:{})},0,0);
 function flat(x){return [x,...x.children.flatMap(flat)];}
 return flat(tree);
}
function count(value) {return (value||'').split(phrase).length-1;}
function detail(route,visual){
 const html=read(route);
 const m=html.match(/<p id="ct-purchase-note"[^>]*>([^<]*)<\/p>/);
 assert.ok(m,'house note exists');
 const start=html.indexOf('      function withoutPurchaseNote(value)'),end=html.indexOf("      document.addEventListener('ct:public-language'",start);
 const short=html.slice(html.indexOf('        var descricaoCurta=withoutPurchaseNote'),html.indexOf("        display('dateTime'"));
 const long=html.match(/^        display\('longDescription'.*$/m)?.[0];
 const nodes={ct:{textContent:m[1]},shortDescription:{},longDescription:{}};
 vm.runInNewContext(html.slice(start,end)+'\n'+short+'\n'+long,{$:id=>nodes[id],v:visual,tr:s=>s,locale:()=> 'pt-BR'});
 return nodes;
}
const cases=[
 ['texto próprio','Bloco de rua no Recife.','Retirada na loja BSW.','Bloco de rua no Recife.','Retirada na loja BSW.'],
 ['frase como descrição',phrase,phrase,'',null],
 ['descrição ausente',undefined,undefined,'',null],
 ['frase misturada e repetida','Bloco de rua. '+phrase+' '+phrase,'Retirada na loja. '+phrase,'Bloco de rua.','Retirada na loja.'],
 ['frases consecutivas e acento decomponível',phrase+phrase.normalize('NFD'),phrase.normalize('NFD')+phrase,'',null],
 ['mudança de caixa e espaço','GARANTA SEU INGRESSO COM SEGURANÇA PELA CARIOCA\u00a0TICKET!',undefined,'',null]
];
for(const [name,desc,long,rest,longRest] of cases){
 test(name+' — uma vez no card e em cada ficha',()=>{
   const tree=card(desc), paragraphs=tree.filter(x=>x.tag==='p').map(x=>x.textContent);
   assert.equal(paragraphs.map(count).reduce((a,b)=>a+b,0),1);
   assert.deepEqual(tree.filter(x=>x.className==='catalog-description').map(x=>x.textContent),rest?[rest]:[]);
   assert.ok(tree.find(x=>x.href==='/checkout/?evento=B'));
   for(const route of ['evento/index.html','evento-v2/index.html']){
     const n=detail(route,{descricaoCurta:desc,descricaoCompleta:long});
     assert.equal(n.shortDescription.hidden,!rest);
     assert.equal(n.shortDescription.textContent,rest);
     if(longRest)assert.equal(n.longDescription.textContent,longRest);
     assert.equal(Object.values(n).map(x=>count(x.textContent)).reduce((a,b)=>a+b,0),1);
     assert.equal(n.ct.textContent,phrase);
   }
 });
}
test('agenda não promete compra em card editorial ou fechado',()=>{
 for(const options of [{closed:true},...(read('assets/public-event-catalog.js').includes('event.editorial.versao===1')?[{editorial:true}]:[])]){
  const tree=card(phrase,options);
  assert.equal(tree.filter(x=>x.textContent===phrase).length,0);
  assert.equal(tree.filter(x=>x.href?.startsWith('/checkout/')).length,0);
 }
});
test('cache bust da Home e nota respeita a decisão de venda nas fichas',()=>{
 assert.match(read('index.html'),/public-event-catalog\.js\?v=ct-frase-unica-20261218/);
 for(const r of ['evento/index.html','evento-v2/index.html']){
   const html=read(r);
   assert.match(html,/<main id="app" class="hidden">[\s\S]*?<p id="ct-purchase-note" class="lead" lang="pt-BR" translate="no">/);
   assert.ok(html.includes('#app:has(#buyHero:is([href^="/checkout/"],[href^="/checkout-v2/"])) #ct-purchase-note{display:block}'));
 }
});
