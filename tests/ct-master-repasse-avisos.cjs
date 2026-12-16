const {chromium}=require('playwright');const assert=require('node:assert/strict'),fs=require('fs');
const h=fs.readFileSync(__dirname+'/../backoffice/eventos/index.html','utf8');
const body=h.match(/<details id="ctRepAvisos"[\s\S]*?<\/details>/)[0];
const script=h.slice(h.indexOf('/* Camada interna'),h.indexOf('function toast(t)'));
const mock=`
const STORAGE='test',state={session:{token:'teste'}},readSession=()=>state.session;
const $=id=>document.getElementById(id);
const boxRep=$('fila'),repRefresh=$('refresh');
let audits=0, lida=false, erro=false;
function rpc(m,args){
 if(m!=='ctRepasseAvisosMasterPROD'||args[0]!=='teste'||erro)return Promise.resolve({ok:false});
 if(args[1].acao==='MARCAR_LIDA'){audits++;lida=true;return Promise.resolve({ok:true,id:args[1].id,auditoriaId:'AUD-TESTE'});}
 return Promise.resolve({ok:true,avisos:[{id:'a'.repeat(64),eventoId:'EVT-FALTA',nome:'Sem ata',tipo:'SEM_FECHAMENTO_OFICIAL',ato:null,revisao:null,lida},
  {id:'b'.repeat(64),eventoId:'EVT-REVISAO',nome:'Com ata',tipo:'PENDENCIA_MASTER_REPASSE',lida:false,ato:'FECHAMENTO-TESTE',revisao:'CONFERENCIA-'+'b'.repeat(64)}]});
}
boxRep.addEventListener('toggle',()=>{if(boxRep.open)ctRepConsultar();});
function ctRepConsultar(){
 if(!$('ctRepFila-EVT-FALTA')){let b=document.createElement('div');b.id='ctRepFila-EVT-FALTA';b.tabIndex=-1;boxRep.append(b);}
 focarFilaAvisoNot();
}`;
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.CT_CHROMIUM||undefined,args:['--no-sandbox']});
try{
 const p=await b.newPage({viewport:{width:390,height:720}});
 let rede=0;await p.route('**/*',r=>{rede++;return r.abort()});
 await p.setContent(body+'<details id="fila"><summary>Fila</summary><button id="refresh">Atualizar</button></details><script>'+mock+'\n'+script+'</script>');
 await p.getByText('Notificações da fila de repasse',{exact:true}).click();
 await p.getByText('2 não lidos',{exact:false}).waitFor({timeout:3000});
 const row=p.locator('#ctRepAvisosLista li').filter({hasText:'Sem ata'});
 assert.match(await row.innerText(),/Valor indisponível/);assert.doesNotMatch(await row.innerText(),/R\$|: 0/);
 assert.equal(await p.evaluate(()=>audits),0);
 await row.getByRole('link',{name:'Abrir item da fila'}).click();
 await p.waitForFunction(()=>document.activeElement.id==='ctRepFila-EVT-FALTA');
 await row.getByRole('button',{name:'Marcar como lida'}).click();
 await p.getByText(/Leitura registrada na auditoria: AUD-TESTE/).waitFor({timeout:3000});
 await p.getByRole('button',{name:'Atualizar notificações'}).click();
 await p.getByText('1 não lidos',{exact:false}).waitFor({timeout:3000});
 assert.equal(await p.evaluate(()=>audits),1);
 assert.equal(await row.getByRole('button',{name:'Marcar como lida'}).count(),0);
 await p.evaluate(()=>{erro=true;});await p.getByRole('button',{name:'Atualizar notificações'}).click();
 await p.getByText(/Não foi possível consultar os avisos/).waitFor({timeout:3000});
 assert.equal(await p.locator('#ctRepAvisosLista li').count(),0);
 assert.equal(rede,0);
 console.log('OK: avisos internos, valor indisponível, foco no item, lida persistida pelo contrato e falha sem dados.');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
