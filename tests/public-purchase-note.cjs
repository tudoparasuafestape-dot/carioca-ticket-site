'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'),vm=require('node:vm'),test=require('node:test');
const root=process.env.CT_COPY_ROOT||'.';
const read=p=>fs.readFileSync(root+'/'+p,'utf8');
const phrase='Garanta seu ingresso com segurança pela Carioca Ticket.';
function card(desc,options={}){
 const script=read('assets/public-event-catalog.js');
 const start=script.indexOf("    function text(value)"),end=script.indexOf("    function validTemporal(event)",start);
 function el(tag){
  return {tag,children:[],dataset:{},attrs:{},className:'',classList:{add(){}},appendChild(n){this.children.push(n)},append(...nodes){this.children.push(...nodes)},setAttribute(k,v){this.attrs[k]=v}};
 }
 const context={document:{createElement:el,documentElement:{lang:'pt-BR'}},window:{CTAdvanceSales:{closed:()=>!!options.closed,message:'Evento encerrado'}},I:null,tr:(key,v)=>v,location:{origin:'https://fixture.invalid'},URL,grid:{dataset:{}},coverOfficial:{id:'M'}};
 vm.runInNewContext(script.slice(start,end),context);
 const tree=context.card({id:'B',nome:'BSW fictício',visual:{descricaoCurta:desc},...(options.editorial?{editorial:{versao:1}}:{})},0,0);
 function flat(x){return [x,...x.children.flatMap(flat)];}
 return flat(tree);
}
test('BSW preserva o texto da produção e acrescenta o aviso junto ao botão',()=>{
 const nodes=card('Descrição própria do BSW.');
 assert.equal(nodes.filter(x=>x.textContent===phrase).length,1);
 assert.equal(nodes.filter(x=>x.textContent==='Descrição própria do BSW.').length,1);
 const a=nodes.find(x=>x.href==='/checkout/?evento=B');
 assert.ok(a);assert.ok(a.attrs['aria-labelledby']);
});
test('Malokas sem repetição, e frase não chama evento fechado ou editorial para comprar',()=>{
 assert.equal(card(phrase).filter(x=>x.textContent===phrase).length,1);
 assert.equal(card(phrase,{closed:true}).filter(x=>x.textContent===phrase).length,0);
 assert.equal(card('',{editorial:true}).filter(x=>x.textContent===phrase).length,0);
 assert.equal(card(phrase,{closed:true}).filter(x=>x.href?.startsWith('/checkout/')).length,0);
});
test('Home carrega a nova versão; ambas as fichas ligam a frase ao link de checkout existente',()=>{
 assert.match(read('index.html'),/public-event-catalog\.js\?v=ct-frase-compra-segura-20261218/);
 for(const r of ['evento/index.html','evento-v2/index.html']){
  const html=read(r);
  assert.ok(html.includes('id="ct-purchase-note" class="lead" lang="pt-BR" translate="no">'+phrase+'</p>'));
  assert.ok(html.includes('#app:has(#buyHero:is([href^="/checkout/"],[href^="/checkout-v2/"])) #ct-purchase-note{display:block}'));
  assert.ok(html.includes("descricaoCurta.replace(/[.!?]+$/, '')===fraseCompra.slice(0,-1)"));
 }
});
