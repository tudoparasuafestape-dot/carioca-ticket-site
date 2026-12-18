'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),test=require('node:test');
const root=process.env.CT_PIX_CHECKOUT_ROOT||'.';
const PIX='ctCheckoutPixPublicoIniciarPROD';
const STATUS='ctCheckoutTentativaStatusPublicoPROD';
function bridge(path, {unpatched=false}={}){
 let html=fs.readFileSync(root+'/'+path+'/index.html','utf8');
 if(unpatched) html=html.replace("        method==='ctCuponsPublicoValidarSeguroPROD'?22000:\n        method==='ctCheckoutPixPublicoIniciarPROD'&&Array.isArray(args)&&args[0]&&args[0].formaPagamento==='PIX'?120000:45000)", "        method==='ctCuponsPublicoValidarSeguroPROD'?22000:45000)");
 const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)],script=scripts.find(x=>x[1].includes("new Error('CT_PUBLIC_RPC_TIMEOUT')"))?.[1];
 assert.ok(script); let clock=0,key=0,timers=new Map(),posted=[],handlers={};
 const setTimeout=(fn,delay)=>{const id=++key;timers.set(id,{due:clock+delay,fn});return id;};
 const advance=ms=>{const end=clock+ms;while(true){const next=[...timers].sort((a,b)=>a[1].due-b[1].due)[0];if(!next||next[1].due>end)break;timers.delete(next[0]);clock=next[1].due;next[1].fn();}clock=end;};
 function el(tag){return {tag,children:[],style:{},setAttribute(){},appendChild(n){this.children.push(n);},remove(){this.removed=true;},submit(){const fields=Object.fromEntries(this.children.map(n=>[n.name,n.value]));posted.push({fields,target:this.target});}};}
 const window={crypto:{randomUUID:()=> 'SINTETICO-'+key},addEventListener:(k,f)=>handlers[k]=f,location:{search:'',hash:'',hostname:'cariocaticket.com.br',origin:'https://cariocaticket.com.br'}};
 const document={createElement:el,body:{append(){}}};
 vm.runInNewContext(script,{window,document,location:window.location,crypto:window.crypto,URLSearchParams,setTimeout,clearTimeout:k=>timers.delete(k)});
 const ok=[],fail=[],run=window.google.script.run.withSuccessHandler(v=>ok.push(v)).withFailureHandler(e=>fail.push(e.message));
 function reply(payload, index=0){handlers.message({origin:'https://script.google.com',data:{ctMinhaCariocaPost:true,id:posted[index].fields.ctMinhaCariocaRequestId,ok:true,resultado:payload}});}
 return {advance,posted,ok,fail,run,reply};
}
const fakeOrder={sucesso:true,pedido:{id:'PED-FICTICIO',status:'AGUARDANDO_PAGAMENTO'},pix:{codigo:'SIMULADO-NAO-PAGAVEL'}};
for(const path of ['checkout','checkout-v2'])test(path+' recebe o mesmo Pix simulado aos 50,224 s sem outra submissão',()=>{
 const t=bridge(path);
 t.run[PIX]({eventoId:'EVT-FICTICIO-NOVO',formaPagamento:'PIX',idempotenciaChave:'CHK-SINTETICO'});
 assert.equal(t.posted.length,1);assert.match(t.posted[0].fields.argsJson,/CHK-SINTETICO/);
 t.advance(50224);assert.deepEqual(t.fail,[]);
 t.reply(fakeOrder);t.reply(fakeOrder);t.advance(100000);
 assert.deepEqual(t.ok,[fakeOrder]);assert.deepEqual(t.fail,[]);assert.equal(t.posted.length,1);
});
test('controle negativo: orçamento anterior descarta a resposta aos 50,224 s',()=>{
 const t=bridge('checkout',{unpatched:true});
 t.run[PIX]({formaPagamento:'PIX',idempotenciaChave:'CHK-SINTETICO'});
 t.advance(50224);t.reply(fakeOrder);
 assert.deepEqual(t.ok,[]);assert.deepEqual(t.fail,['CT_PUBLIC_RPC_TIMEOUT']);assert.equal(t.posted.length,1);
});
test('prazo máximo continua fechado: timeout e consulta de status nunca reenviam criação',()=>{
 const t=bridge('checkout');
 t.run[PIX]({formaPagamento:'PIX',idempotenciaChave:'CHK-SINTETICO'});
 t.advance(119999);assert.deepEqual(t.fail,[]);t.advance(1);
 assert.deepEqual(t.fail,['CT_PUBLIC_RPC_TIMEOUT']);t.reply(fakeOrder);
 t.run[STATUS]('EVT-FICTICIO-NOVO','PIX','CHK-SINTETICO');t.advance(45000);
 assert.deepEqual(t.ok,[]);
 assert.equal(t.posted.filter(p=>p.fields.metodo===PIX).length,1);
 assert.equal(t.posted.filter(p=>p.fields.metodo===STATUS).length,1);
});
test('cartão e prazos de catálogo/cotação ficam iguais no checkout original',()=>{
 for(const [method,arg,deadline] of [[PIX,{formaPagamento:'CREDIT_CARD'},45000],['ctCheckoutPublicoCarregarEventoPROD',{},32000],['ctPoliticaComercialPreviewPublicoPROD',{},22000]]){
  const t=bridge('checkout');t.run[method](arg);
  t.advance(deadline-1);assert.deepEqual(t.fail,[]);t.advance(1);assert.deepEqual(t.fail,['CT_PUBLIC_RPC_TIMEOUT']);
 }
});
