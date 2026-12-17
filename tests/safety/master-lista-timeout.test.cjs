const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('backoffice/eventos/index.html','utf8');
function harness(){
 const s=html.match(/<script>\s*([\s\S]+?)<\/script>/)[1];
 const snippet=s.slice(s.indexOf('var APP='),s.indexOf('/* Fila de conferência'));
 let now=0, seq=0, listener, requests=[];
 const timers=new Map();
 function elem(){return {style:{},appendChild(){},remove(){this.removed=true},submit(){requests.push(this)}}}
 const box={crypto:{randomUUID:()=>String(++seq)},window:{addEventListener:(_,f)=>listener=f},document:{createElement:elem,body:{append(){}}},setTimeout(f,ms){const id=Symbol();timers.set(id,{f,t:now+ms});return id},clearTimeout(id){timers.delete(id)}};
 vm.createContext(box);vm.runInContext(snippet+'\nthis.call=rpc;this.pendingState=pending;',box);
 return {box,requests,reply(id){listener({origin:'https://script.google.com',data:{ctMinhaCariocaPost:true,id,ok:true,resultado:{sucesso:true,autorizado:true}}})},advance(n){now+=n;for(const [id,x] of timers)if(x.t<=now){timers.delete(id);x.f()}}};
}
test('lista aceita resposta oficial após 30 s sem repetir chamada',async()=>{
 const h=harness(), p=h.box.call('ctEventoGovernancaMasterListarPROD',['mock',{}]);
 h.advance(85000);
 assert.equal(h.requests.length,1);
 assert.equal(Object.keys(h.box.pendingState).length,1);
 h.reply('GOVEVT-1');assert.equal((await p).autorizado,true);
});
test('lista limpa a consulta sem resposta aos 150 s',async()=>{
 const h=harness(), p=h.box.call('ctEventoGovernancaMasterListarPROD',['mock',{}]);const check=assert.rejects(p,e=>e.code==='CT_MASTER_TIMEOUT');
 h.advance(149999);assert.equal(Object.keys(h.box.pendingState).length,1);
 h.advance(1);await check;assert.equal(Object.keys(h.box.pendingState).length,0);
});
test('decisão continua com a janela original e sem retentativa',async()=>{
 const h=harness(),p=h.box.call('ctEventoGovernancaMasterDecidirPROD',['mock']);const check=assert.rejects(p,e=>e.code==='CT_MASTER_TIMEOUT');
 h.advance(45000);await check;assert.equal(h.requests.length,1);
});
