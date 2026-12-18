'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {test}=require('node:test');
const clock=require('../assets/public-catalog-clock.js');
for(const route of ['evento','evento-v2']){
  const html=fs.readFileSync(path.join(__dirname,'..',route,'index.html'),'utf8');
  const start=html.indexOf('      function suspendEventOffer(){');
  const finish=html.indexOf('      function load(availabilityOnly){',start);
  const code=html.slice(start,finish);
  function harness({loading=false,handshake=false}={}){
    const handlers={},effects={refresh:0,stale:0}; let now=0;
    const lease=clock.create({now:()=>now,schedule:()=>1,cancel:()=>{}});
    const ticket=lease.begin();
    const doc={visibilityState:'visible',addEventListener:(e,f)=>handlers[e]=f};
    const env={window:{addEventListener:(e,f)=>handlers[e]=f},document:doc,eventLease:lease,state:{eventoId:'EVT-FIXTURE'},
      loadRunning:loading,eventOfferWasSuspended:false,herminhoOfferSuspended:false,staleEventOffer:()=>effects.stale++,
      scheduleEventRefresh:()=>effects.refresh++};
    vm.runInNewContext(code,env);
    const offer={temporalVersion:1,eligibilityContract:'CT_PUBLIC_ELIGIBILITY_EXCLUSIVE_V1',
      serverNow:'2030-01-01T12:00:00Z',temporalEvaluatedAt:'2030-01-01T12:00:00Z',validUntil:'2030-01-01T12:01:00Z',nextTransitionAt:null};
    if(handshake)assert.equal(lease.accept(offer,ticket),true);
    return {handlers,effects,lease,ticket,offer,doc,tick:n=>{now=n}};
  }
  test(route+' mantém a resposta em trânsito enquanto aba visível',()=>{
    const h=harness({loading:true});
    h.handlers.focus(); h.handlers.online(); h.handlers.visibilitychange(); h.tick(3000);
    assert.equal(h.effects.refresh,0); assert.equal(h.effects.stale,0);
    assert.equal(h.lease.accept(h.offer,h.ticket),true);
  });
  test(route+' só invalida em suspensão real e restauração do histórico',()=>{
    const h=harness({handshake:true});
    h.handlers.focus();h.handlers.online();assert.equal(h.lease.isFresh(),true);
    h.doc.visibilityState='hidden'; h.handlers.visibilitychange(); h.handlers.pagehide();
    assert.equal(h.lease.isFresh(),false);assert.equal(h.effects.stale,1);
    h.doc.visibilityState='visible'; h.handlers.visibilitychange();assert.equal(h.effects.refresh,1);
    const k=harness({handshake:true}); k.handlers.pageshow({persisted:true}); assert.equal(k.lease.isFresh(),false);
    assert.equal(k.effects.refresh,1);
  });
  test(route+' preço do lote vigente vence resumo divergente; falta não vira zero',()=>{
    const i=html.indexOf('      function precoInicialDosLotes'), j=html.indexOf('      function renderCommercial',i);
    const box={money:n=>n.toFixed(2)};
    vm.runInNewContext(html.slice(i,j),box);
    const read=box.precoInicialDosLotes;
    assert.equal(read({menorPreco:'R$ 60,00',tipos:[{lotes:[{precoNumero:50}]}]}),'50.00');
    assert.equal(read({menorPreco:'R$ 60,00',tipos:[{lotes:[{precoNumero:null},{}]}]}),'');
    assert.equal(read({tipos:[{lotes:[{precoNumero:0}]}]}),'0.00');
  });
}
