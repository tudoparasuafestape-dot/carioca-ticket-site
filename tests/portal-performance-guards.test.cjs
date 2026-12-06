const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=f=>fs.readFileSync(f,'utf8');
const FUN=(s,first,next)=>s.slice(s.indexOf(first),s.indexOf(next,s.indexOf(first)+first.length));
const events=read('eventos-v2/index.html'),courtesy=read('produtor/cortesias/index.html'),master=read('backoffice/eventos/index.html'),checkout=read('checkout-v2/index.html');
const script=(file)=>{let n=0; for(const m of file.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)) {if(m[1].trim()){new vm.Script(m[1]);n++}} return n;};
test('scripts compilam e o CPF/CNPJ é explicado sem mudar a regra de emissão/pagamento',()=>{
  for(const file of [events,courtesy,master,checkout,read('produtor/ingressos/index.html')])a.ok(script(file)>0);
  a.match(checkout,/aria-describedby="buyerCpfHelp"/);
  a.match(checkout,/inclusive para ingresso gratuito/);
  a.doesNotMatch(checkout,/placeholder="Somente para pagamento"/);
  a.match(checkout,/if\(onlyDigits\(el\.buyerCpf\.value\)\.length!==11 && onlyDigits\(el\.buyerCpf\.value\)\.length!==14\)/);
  a.match(checkout,/\.ctCheckoutPixPublicoIniciarPROD\(payload\)/);
  const dict=vm.createContext({window:{}});vm.runInContext(read('assets/checkout-translations.js'),dict);
  const t=Object.keys(dict.window.CTCheckoutTranslations).find(x=>x.includes('inclusive para ingresso gratuito'));
  a.deepEqual(Object.keys(dict.window.CTCheckoutTranslations[t]).sort(),['en-US','es','zh-Hans']);
});
test('seleção redesenha o evento da lista confirmada sem RPC; cancelar não muda a seleção',async()=>{
  for(const approve of [false,true]) {
    const item={id:'EVT-INTERNO-1',nome:'Fictício'},c={eventosCarregados:[item],ultimaListagemEventos:{eventos:[item],total:1},calls:[],mostrarModalMensagemCT:async()=>approve};
    c.salvarEventoGestaoLocal=id=>c.calls.push(['save',id]);c.preencherTelaEventos=r=>c.calls.push(['render',r.total]);c.carregarEventos=()=>c.calls.push(['fetch']);
    vm.createContext(c);vm.runInContext(FUN(events,'async function ativarEvento(','function publicarEvento('),c);
    await c.ativarEvento(item.id);
    a.deepEqual(c.calls,approve?[['save',item.id],['render',1]]:[]);
  }
});
test('cortesias só consultam eventos do catálogo atual e não exibem dados de outra sessão',async()=>{
 const defer=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return{promise,resolve,reject}};
 for(const situation of ['same','wrong-event','wrong-producer','expired','denied']) {
  const id='EVT-INTERNO-01',cat=defer(),data=defer(),calls=[],messages=[],shown=[];
  const state={session:{token:'S'},produtor:{id:'P'},evento:null,eventos:[],catalogRequest:0,loadRequest:0,catalogStatus:'idle'};
  let tokenOk=true;
  const elem=()=>({innerHTML:'',classList:{add(){}},hasChildNodes:()=>false,insertAdjacentHTML(){}});const dom={};
  const c={state,$:k=>dom[k]??(dom[k]=elem()),eventId:e=>e?.id||'',currentSelection:()=>({}),clearEventData(){},syncControls(){},resetHistory(){},message:s=>messages.push(s),historySessionValid:()=>tokenOk};
  c.render=r=>shown.push(r.evento.id);
  c.query=()=>id;c.esc=x=>String(x??'');
  c.rpc=(name,args)=>{calls.push([name,args[1]]);if(name.includes('Catalogo'))return cat.promise;if(args[1]===id)return data.promise;return Promise.resolve({sucesso:true,autenticado:true,autorizado:true,evento:{id:args[1]},produtorId:'P'})};
  vm.createContext(c);vm.runInContext(FUN(courtesy,"var requiredLinkEvent=query('evento');",'function lotForType(')+FUN(courtesy,'async function load(afterMutation','async function saveLimit('),c);
  const p=c.loadCatalog(id);a.deepEqual(calls.map(x=>x[0]),['ctPortalProdutorCarregarCatalogoEventosPROD']);
  data.resolve({sucesso:true,autenticado:true,autorizado:true,evento:{id},produtorId:situation==='wrong-producer'?'Q':'P'});
  await Promise.resolve();a.deepEqual(shown,[]);
  if(situation==='expired')tokenOk=false;
  cat.resolve({sucesso:true,autenticado:true,autorizado:situation!=='denied',produtorId:'P',eventos:[{id:situation==='wrong-event'?'EVT-OUTRO-001':id}]});
  await p;
  a.deepEqual(shown,situation==='same'?[id]:[]);
  if(situation==='wrong-event'){
   a.equal(calls.length,1);
   a.equal(dom.eventSelect.value,'');
   a.ok(messages.some(s=>s.includes('O evento do link não está disponível')));
  }
  a.equal(calls.filter(x=>x[1]===id).length,['same','wrong-producer'].includes(situation)?1:0);
 }
});
test('Master mostra o recibo do evento certo antes de reler, sem aplicar resposta de outro evento ou sessão',async()=>{
 for(const scenario of ['same','wrong','session','money']){
  const alvo={eventoId:'A',produtorId:'P',riscoStatus:'EM_ANALISE',publicacaoAutorizada:false};let draws=[],calls=[];
  const state={action:'APROVAR',selected:alvo,list:[alvo,{eventoId:'B',produtorId:'P'}],session:{token:'X'},busy:false};
  let release;
  const c={state,$:()=>({value:'',classList:{add(){},remove(){}}}),readSession:()=>({token:scenario==='session'?'Y':'X'}),
   rpc:async()=>({sucesso:true,autorizado:true,movimentouDinheiro:scenario==='money',publicouVendas:false,evento:{eventoId:scenario==='wrong'?'B':'A',produtorId:'P',riscoStatus:'APROVADO',publicacaoAutorizada:true}}),
   renderList:()=>draws.push(state.list[0].riscoStatus),renderDetail(){},closeDecision(){},toast(){},load(){calls.push('load');return new Promise(r=>{release=r})}};
  vm.createContext(c);vm.runInContext(FUN(master,'async function confirmDecision()','$(\x27refresh\x27).addEventListener'),c);
  const p=c.confirmDecision();await new Promise(setImmediate);
  a.deepEqual(draws,scenario==='same'?['APROVADO']:[]);
  a.equal(calls.length,['same','wrong'].includes(scenario)?1:0);
  release?.();await p;
 }
});
