'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),test=require('node:test');
const src=fs.readFileSync(process.env.CT_PREVIEW_SRC||'conferencia/preflight/master-preview.js','utf8');
function ctx(){
 const window={addEventListener:(_,fn)=>listen=fn,removeEventListener:()=>{listen=null;}};
 const frame={contentWindow:{parent:window},remove(){}};
 const form={remove(){},append(f){this[f.name]=f.value;},submit(){}};
 let listen,callback,budget;
 const v={window,document:{createElement:n=>n==='iframe'?frame:n==='form'?form:{},body:{append(){}}},
  crypto:{randomUUID:()=> 'read123'},APP:'https://script.google.com/test',setTimeout:(f,ms)=>{callback=f;budget=ms;},clearTimeout:()=>{callback=null;}};
 vm.createContext(v);vm.runInContext('let pending;'+src.slice(src.indexOf('function serverRead('),src.indexOf('const validSha')),v);
 return {start:m=>v.serverRead('token',[],m),budget:()=>budget,reply:(elapsed,origin='https://script.google.com',source=frame.contentWindow)=>{
   if(elapsed>=budget)callback?.();listen?.({origin,source,data:{id:form.ctMinhaCariocaRequestId,ctMinhaCariocaPost:true,ok:true,resultado:'olido'}});
 },end:()=>callback?.()};
}
test('a leitura que leva 81,178 s ainda chega ao usuário',async()=>{
 const c=ctx(),r=c.start('ctMasterPreviaDoisCheckoutsPROD');assert.equal(c.budget(),120000);c.reply(81178);assert.equal(await r,'olido');
});
test('malote mantém o limite anterior; leitura continua limitada',async()=>{
 const c=ctx(),q=c.start('ctMasterPublicacaoMaloteReciboPROD');assert.equal(c.budget(),65000);c.reply(81178);await assert.rejects(q,/PREVIA_MASTER_TIMEOUT/);
 const n=c.start('ctMasterPreviaDoisCheckoutsPROD');c.reply(120001);await assert.rejects(n,/PREVIA_MASTER_TIMEOUT/);
});
test('respostas de origem ou quadro fora do vínculo não passam',async()=>{
 const c=ctx(),r=c.start('ctMasterPreviaDoisCheckoutsPROD');c.reply(3000,'https://example.invalid');c.reply(3000,'https://script.google.com',{});c.end();await assert.rejects(r,/PREVIA_MASTER_TIMEOUT/);
});
