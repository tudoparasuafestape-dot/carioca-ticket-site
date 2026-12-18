'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const Share=require('../assets/public-share-index.js');
const Clock=require('../assets/public-catalog-clock.js');
const id='EVT-PROVA-PUBLICA-01';
const instant=x=>new Date(x).toISOString();
const now=Date.parse('2026-12-18T20:04:50.000Z');
const canonical=Share.HOME+'evento/?evento='+id;
const row={id,modoAcesso:'PUBLICO',links:{evento:canonical},
  temporal:{state:'TEMPORAL_V1',temporalVersion:1,inicioEm:instant(now+120000),fimEm:instant(now+240000)}};
const envelope={sucesso:true,eligibilityContract:Clock.eligibilityContract,temporalVersion:1,total:1,eventos:[row],
  temporalEvaluatedAt:instant(now),serverNow:instant(now),validUntil:instant(now+30000),nextTransitionAt:instant(now+240000)};
function prove(edit={},requested=id, elapsed=0){
 let local=0;
 const lease=Clock.create({now:()=>local,schedule:()=>0,cancel:()=>{}});
 const ticket=lease.begin(); local=elapsed;
 const result=Share.directFromPublicCatalog({...envelope,...edit},requested,Clock,lease,ticket);
 lease.dispose();return result;
}
test('catálogo oficial, evento público exato: URL canônica, sem parâmetros extras',()=>assert.equal(prove(),canonical));
test('evento não listado, privado, sem modo de acesso ou status de acesso atual inválido',()=>{
 for(const mode of ['NAO_LISTADO','PRIVADO_CONVITE',undefined])
  assert.equal(prove({eventos:[{...row,modoAcesso:mode}]}),Share.HOME);
 assert.equal(prove({sucesso:false}),Share.HOME);
});
test('catálogo incompleto, duplicado, expirado ou sem selo não abre',()=>{
 assert.equal(prove({eventos:[]}),Share.HOME);
 assert.equal(prove({total:2,eventos:[row,row]}),Share.HOME);
 assert.equal(prove({},id,30000),Share.HOME);
 assert.equal(prove({eligibilityContract:'LEGADO'}),Share.HOME);
 assert.equal(prove({cacheStale:true}),Share.HOME);
});
test('não cria link de evento ausente, legado, encerrado, editorial ou capa restrita',()=>{
 assert.equal(prove({},'EVT-OUTRO'),Share.HOME);
 for(const extra of [{editorial:{versao:1}},{capaInlineV2:true},
    {temporal:{state:'LEGADO_SEM_FIM'}},
    {temporal:{...row.temporal,inicioEm:instant(now-360000),fimEm:instant(now-1)}}]){
  assert.equal(prove({eventos:[{...row,...extra}]}),Share.HOME);
 }
});
test('bloqueia domínio indevido, query extra e ID trocado',()=>{
 for(const evento of [canonical+'&convite=x',canonical+'#frag','https://example.com/evento/?evento='+id,
  Share.HOME+'evento/?evento=EVT-OUTRO']) assert.equal(prove({eventos:[{...row,links:{evento}}]}),Share.HOME);
});
test('índice publicado mantém prévia existente e respeita o fim',()=>{
 const index={schema:'CT_PUBLISHED_SHARE_INDEX_V1',revision:'a'.repeat(64),generatedAt:instant(now),
  entries:[{eventId:id,detailUrl:canonical,sharePath:'/compartilhar/'+id+'/',endsAt:instant(now+120000)}],fallbacks:[]};
 assert.equal(Share.select(index,id,now),Share.HOME+'compartilhar/'+id+'/');
 assert.equal(Share.select(index,id,now+120000),Share.HOME);
});
test('índice com URL direta datada mantém legados e recusa fim ou rota indevida',()=>{
 const fallback={eventId:'EVT-LEGADO',detailUrl:Share.HOME+'evento/?evento=EVT-LEGADO',reason:'NO_VERIFIABLE_END'};
 const direct={eventId:id,detailUrl:canonical,endsAt:instant(now+120000)};
 const index={schema:'CT_PUBLISHED_SHARE_INDEX_V1',revision:'a'.repeat(64),generatedAt:instant(now),direct:[direct],entries:[],fallbacks:[fallback]};
 assert.equal(Share.select(index,id,now),canonical);
 assert.equal(Share.select(index,id,now+120000),Share.HOME);
 assert.equal(Share.select(index,'EVT-LEGADO',now),fallback.detailUrl);
 assert.equal(Share.select({...index,direct:[{...direct,sharePath:'/compartilhar/'+id+'/'}]},id,now),Share.HOME);
 assert.equal(Share.select({...index,direct:[direct,direct]},id,now),Share.HOME);
});
