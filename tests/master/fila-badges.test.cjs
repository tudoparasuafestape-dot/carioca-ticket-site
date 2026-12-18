const a=require('node:assert/strict');const vm=require('node:vm');const fs=require('node:fs');const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../../backoffice/index.html'),'utf8');
const script=html.match(/<script>\n([\s\S]*?)<\/script>/)[1];
new vm.Script(script);
const source=script.slice(script.indexOf('var badgeSeq'),script.indexOf('async function load(filters)'));
const badges=['producerPendingBadge','payPendingBadge','eventGovernanceBadge'];
const ok=(k,v)=>({sucesso:true,autorizado:true,[k]:v});
function context(){const out=Object.fromEntries(badges.map(k=>[k,{textContent:''}]));let token='A';const calls=[];const x={state:{session:{token}},$:id=>out[id],readSession:()=>token?{token}:null,rpc:(m,args)=>new Promise((resolve,reject)=>calls.push({m,args,resolve,reject}))};vm.createContext(x);vm.runInContext(source,x);return {x,calls,values:()=>badges.map(k=>out[k].textContent),change:t=>token=t};}
(async()=>{
let w=context(), p=w.x.loadPendingBadges();a.deepEqual(w.values(),['(…)','(…)','(…)']);a.equal(w.calls[2].m,'ctEventoGovernancaMasterListarPROD');a.equal(JSON.stringify(w.calls[2].args),'["A",{}]');w.calls[0].reject(Error('rede'));w.calls[1].resolve(ok('contagem',{abertas:0}));w.calls[2].resolve(ok('contagem',{pendentes:1}));await p;a.deepEqual(w.values(),['(—)','(0)','(1)']);console.log('PASS: fila idêntica, falha independente, zero confirmado');
w=context();p=w.x.loadPendingBadges();w.calls[0].resolve({total:900,sucesso:true,autorizado:false});w.calls[1].resolve(ok('contagem',{abertas:-1}));w.calls[2].resolve(ok('contagem',{pendentes:'3'}));await p;a.deepEqual(w.values(),['(—)','(—)','(—)']);console.log('PASS: negativa e contagens inválidas não são exibidas');
w=context();p=w.x.loadPendingBadges();let q=w.x.loadPendingBadges();w.calls[3].resolve(ok('total',2));w.calls[4].resolve(ok('contagem',{abertas:0}));w.calls[5].resolve(ok('contagem',{pendentes:3}));await q;w.calls[0].resolve(ok('total',900));w.calls[1].resolve(ok('contagem',{abertas:900}));w.calls[2].resolve(ok('contagem',{pendentes:900}));await p;a.deepEqual(w.values(),['(2)','(0)','(3)']);console.log('PASS: resposta antiga não sobrescreve nova');
w=context();p=w.x.loadPendingBadges();w.change('B');w.x.clearPendingBadges();w.calls[0].resolve(ok('total',900));w.calls[1].resolve(ok('contagem',{abertas:900}));w.calls[2].resolve(ok('contagem',{pendentes:900}));await p;a.deepEqual(w.values(),['','','']);console.log('PASS: troca de sessão não vaza contagem antiga');
w=context();w.change(null);await w.x.loadPendingBadges();a.equal(w.calls.length,0);console.log('PASS: sessão sem token não consulta');
})().catch(e=>{console.error(e);process.exitCode=1});