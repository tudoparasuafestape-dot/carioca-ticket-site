const {chromium}=require('playwright');const assert=require('node:assert/strict'),fs=require('fs');
const h=fs.readFileSync(__dirname+'/../backoffice/eventos/index.html','utf8');
const body=h.match(/<details id="ctRepFila"[\s\S]*?<\/details>/)[0];
const script=h.slice(h.indexOf('/* Fila de conferência'),h.indexOf('function toast(t)'));
const mock=`
const STORAGE='test', state={session:{token:'teste'}},readSession=()=>state.session;
const $=id=>document.getElementById(id);let allow=true, audit=0;
function rpc(m,args){if(!allow||args[0]!=='teste')return Promise.resolve({ok:false});
 if(m==='ctRepasseFilaMasterAuditarPROD'){audit++;return Promise.resolve({ok:true,auditoriaId:'AUD-TESTE'});}
 if(m!=='ctRepasseFilaMasterListarPROD')throw Error(m);
 return Promise.resolve({ok:true,itens:[
  {eventoId:'EVT-A1A',nome:'Sem fechamento',status:'FECHAMENTO_INDISPONIVEL',brutoComercialCentavos:null,valorRepasseCentavos:null,ato:null,revisao:null,origem:null,impressao:'a'.repeat(64)},
  {eventoId:'EVT-B1B',nome:'Com fechamento',status:'REPASSE_EM_REVISAO',brutoComercialCentavos:12345,valorRepasseCentavos:null,ato:'FECHAMENTO-TESTE',revisao:'CONFERENCIA-'+'b'.repeat(64),origem:'INDICE_OFICIAL_DE_FECHAMENTOS',impressao:'c'.repeat(64)}
 ]});
}`;
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.CT_CHROMIUM||undefined,args:['--no-sandbox']});
try{
const p=await b.newPage({viewport:{width:390,height:760}});
let network=0;await p.route('**/*',r=>{network++;return r.abort()});
await p.setContent(body+'<script>'+mock+'\n'+script+'</script>');
await p.getByText('Fila de repasse · conferência Master').click();
await p.getByText('Com fechamento',{exact:true}).waitFor({timeout:3000});
const rows=p.locator('#ctRepResultados li');
assert.equal(await rows.count(),2);
assert.match(await rows.first().innerText(),/Bruto comercial no fechamento: indisponível · Valor do repasse: indisponível/);
assert.doesNotMatch(await rows.first().innerText(),/R\$/);
assert.match(await rows.last().innerText(),/123,45.*Valor do repasse: indisponível/);
assert.match(await rows.last().innerText(),/FECHAMENTO-TESTE/);
assert.equal(await p.evaluate(()=>audit),0);
await rows.first().getByRole('button',{name:/Registrar conferência/}).click();
await p.getByText(/AUD-TESTE/).waitFor({timeout:3000});
assert.equal(await p.evaluate(()=>audit),1);
await p.evaluate(()=>{allow=false;});await p.locator('#ctRepConsultar').click();
await p.getByText(/^Fila indisponível/).waitFor({timeout:3000});
assert.equal(await rows.count(),0);
assert.equal(network,0);
console.log('OK: pendente sem zero, bruto distinto de repasse, origem, auditoria somente explícita e falha fechada. Sem rede.');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
