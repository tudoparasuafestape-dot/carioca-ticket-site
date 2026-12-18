const vm=require('node:vm'), assert=require('node:assert/strict'),fs=require('node:fs');
for (const version of [1,2]) {
 const html=fs.readFileSync(version===1?'produtor/index.html':'produtor-v2/index.html','utf8');
 for (const m of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)) {
   if(m[2].trim() && !/src=/.test(m[1])) {
     if(/type="module"/.test(m[1])) new vm.SourceTextModule(m[2]); else if(!/application\/ld\+json/.test(m[1])) new vm.Script(m[2]);
   }
 }
 const start=version===2?'var ctPainelSequencia=0;':'function trocarEvento(){';
 const f=html.slice(html.indexOf(start),html.indexOf('function renderizarPainel(',html.indexOf(start)));
 const calls=[];const A={id:'outro',nome:'Outro'},B={id:'bsw-fixture',nome:'Evento teste'};
 function h(){
  let hidden=false, rendered=null,errors=[],titleCleared=false,finance=version===2,loading=false;
  const el={eventSelect:{value:A.id},refreshButton:{},eventPickerTitle:{},eventPickerMeta:{},dashboard:{classList:{add(){hidden=true;}}},portalMessage:{},loginMessage:{}};
  const state={produtorAtual:{id:'prod',eventos:[A,B]},eventoAtual:A,token:'fixture',painelSequencia:0,painelEmAndamento:false};
  const c={state,el,setTimeout:()=>1,clearTimeout(){},limparMensagem(){},definirLoading(v){loading=v;},mostrarMensagem(_,m){errors.push(m);},limparSessaoLocal(){state.token='';titleCleared=true;},mostrarLogin(){},registrarErroTecnico(){},renderizarListaSeletorEvento(){},ctFinLimpar(){finance=false;},ctFinAutorizarPainel(){finance=true;},renderizarPainel(p){rendered=p;hidden=false;},ctFinSelecionado:()=>state.token&&state.eventoAtual&&{token:state.token,eventoId:state.eventoAtual.id,produtorId:state.produtorAtual.id},
  ctFinMesmo:(a,b)=>a&&b&&Object.keys(a).every(k=>a[k]===b[k]),google:{script:{get run(){const r={withSuccessHandler(fn){this.ok=fn;return this},withFailureHandler(fn){this.fail=fn;return this},ctPortalProdutorCarregarPainelIsoladoPROD(t,p,e){calls.push({ok:this.ok,fail:this.fail,e})}};return r}}}};
  vm.createContext(c);vm.runInContext(f,c);
  return {c, el,state,select(id){el.eventSelect.value=id;c.trocarEvento();return calls.at(-1)},get check(){return {hidden,rendered,errors,titleCleared,finance,loading}}};
 }
 const reply=(e,cap)=>({autenticado:true,autorizado:true,sucesso:true,painel:{evento:{id:e},resumo:{capacidade:cap}}}); 
 {
  const t=h(), a=t.select(A.id);a.ok(reply(A.id,3000));assert.equal(t.check.rendered.resumo.capacidade,3000);
  const b=t.select(B.id);assert.equal(t.check.hidden,true);b.fail(Error('timeout'));assert.equal(t.check.hidden,true);
 }
 {
  const t=h(),a=t.select(A.id),b=t.select(B.id);a.ok({autenticado:false});assert.equal(t.check.titleCleared,false);assert.equal(t.check.loading,true);b.ok(reply(B.id,1025));a.fail(Error('late'));assert.equal(t.check.errors.length,0);assert.equal(t.check.rendered.resumo.capacidade,1025);assert.equal(t.check.hidden,false);
 }
 {
  const t=h(),b=t.select(B.id);b.ok(reply(A.id,3000));assert.equal(t.check.hidden,true);assert.equal(t.check.rendered,null);assert.match(t.check.errors[0],/confirmar os dados/);if(version===2)assert.equal(t.check.finance,false);
 }
 {
  const t=h(),b=t.select(B.id);b.ok({autenticado:true,autorizado:false,sucesso:false});assert.equal(t.check.hidden,true);assert.equal(t.check.rendered,null);assert.match(t.check.errors[0],/não possui autorização/);if(version===2)assert.equal(t.check.finance,false);
 }
 {
  const t=h(),b=t.select(B.id);t.select('');b.ok(reply(B.id,1025));assert.equal(t.check.hidden,true);assert.equal(t.check.rendered,null);assert.equal(t.check.loading,false);
 }
 console.log('Portal '+version+': 5/5; scripts válidos');
}
