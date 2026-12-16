const {chromium}=require('playwright');const assert=require('node:assert/strict'),fs=require('fs');
const h=fs.readFileSync(__dirname+'/../backoffice/eventos/index.html','utf8');
const markup=h.match(/<details id="ctMasterTotais"[\s\S]*?<\/details>/)[0];
const script=h.slice(h.indexOf("const tmBox=$('ctMasterTotais')"),h.indexOf('function toast(t)'));
const mock=`
const STORAGE='test',state={session:{token:'teste'}},readSession=()=>state.session,$=id=>document.getElementById(id);
let calls=[], authorized=true;
function rpc(m,args){
 if(!authorized||m!=='ctMasterTotaisProdutorPROD'||args[0]!=='teste')return Promise.resolve({ok:false});
 const f=args[1];calls.push(f);
 const src={eventoId:'EVT-OFICIAL',nome:'Oficial',dia:'2026-11-07',origem:'INDICE_OFICIAL_DE_FECHAMENTOS',ato:'FECHAMENTO-TESTE',revisao:'CONFERENCIA-'+'a'.repeat(64),valores:{confirmados:null,cancelados:null,brutoCentavos:15400,liquidoCentavos:null}};
 const mk=(nome,produtorId,official)=>({nome,produtorId,eventosNoRecorte:official?2:1,eventosEmFechamento:official?1:0,
 fontes:official?[src]:[],metricas:Object.fromEntries(Object.keys(src.valores).map(k=>[k,{total:official?src.valores[k]:null,cobertura:official&&typeof src.valores[k]==='number'?1:0}]))});
 const opcoes=[{nome:'Produtor A',id:'PROD-AAA'},{nome:'Produtor B',id:'PROD-BBB'}];
 const r={ok:true,recibo:'AUD-TESTE',semData:0,opcoes,produtores:[mk('Produtor A','PROD-AAA',true),mk('Produtor B','PROD-BBB',false)].filter(g=>!f.produtor||g.produtorId===f.produtor)};
 return Promise.resolve(r);
}
`;
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.CT_CHROMIUM||undefined,args:['--no-sandbox']});
try{
 const p=await b.newPage({viewport:{width:390,height:760}});
 let prod=0;await p.route('**/*',r=>{prod++;return r.abort()});
 await p.setContent(markup+'<script>'+mock+'\n'+script+'</script>');
 await p.getByText('Totais oficiais por produtor',{exact:true}).click();
 await p.getByText(/Registro da consulta: AUD-TESTE/).waitFor({timeout:3000});
 const rows=p.locator('#ctMasterTotaisResultados li'), a=rows.filter({hasText:'Produtor A'}), bRow=rows.filter({hasText:'Produtor B'});
 assert.match(await a.innerText(),/Vendas brutas comerciais: R\$\s154,00.*subtotal/);
 assert.match(await a.innerText(),/Líquido de repasse: indisponível/);assert.match(await bRow.innerText(),/Eventos com fechamento oficial: indisponível/);
 assert.doesNotMatch(await bRow.innerText(),/R\$/);await a.getByText('Origem e revisão por evento').click();
 assert.match(await a.innerText(),/FECHAMENTO-TESTE.*CONFERENCIA-/);
 await p.locator('#ctMasterTotaisProdutor').selectOption('PROD-BBB');await p.locator('#ctMasterTotaisDe').fill('2026-10-01');
 await p.locator('#ctMasterTotaisSituacao').selectOption('SEM_FECHAMENTO');
 await p.getByRole('button',{name:'Consultar totais'}).click();
 await p.getByText(/Registro da consulta: AUD-TESTE/).waitFor({timeout:3000});
 assert.equal(await a.count(),0);assert.equal(await bRow.count(),1);assert.equal(await p.evaluate(()=>calls.at(-1).situacao),'SEM_FECHAMENTO');
 assert.equal(await p.evaluate(()=>calls.at(-1).de),'2026-10-01');
 await p.evaluate(()=>{authorized=false;});await p.getByRole('button',{name:'Consultar totais'}).click();
 await p.getByText(/Consulta oficial indisponível/).waitFor({timeout:3000});assert.equal(await rows.count(),0);assert.equal(prod,0);
 console.log('OK: subtotais oficiais, filtros enviados, comprovante, fontes e indisponível sem inventar números.');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
