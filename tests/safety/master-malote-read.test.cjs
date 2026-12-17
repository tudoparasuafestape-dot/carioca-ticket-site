'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('conferencia/preflight/master-preview.js','utf8');
const start=source.indexOf('function politicaMaloteMaster'),end=source.indexOf('function serverRead',start);
a.ok(start>=0&&end>start);
const rule=vm.runInNewContext(source.slice(start,end)+'\npoliticaMaloteMaster');
const now=1000000;
const malote=(op,until=now+240000)=>JSON.stringify({mac:'a'.repeat(64),raw:JSON.stringify({type:'CT_MALOTE_PEDIDO_V1',op,validUntil:until})});
test('a leitura real observada em 114 s está dentro do limite sem estender validade',()=>{
 const r=rule(malote('ler_contexto_recibo'),now);
 a.equal(r.leitura,true);a.equal(r.espera,150000);a.equal(r.maxBytes,4000);
 a.equal(rule(malote('ler_contexto_recibo',now+125000),now).espera,123500);
});
test('registro e confirmação esperam 150 s sem mudar limites de bytes; outras ações mantêm o prazo',()=>{
 for(const o of ['registrar_recibo','confirmar_recibo']){
  const r=rule(malote(o),now);a.equal(r.leitura,false);a.equal(r.espera,150000);a.equal(r.maxBytes,3200);
  a.equal(rule(malote(o,now+93000),now).espera,91500);
  a.throws(()=>rule(malote(o,now+1000),now),/MALOTE_VENCIDO_OU_INVALIDO/);
 }
 for(const o of ['registrar_manifesto','registrar_verificador','ler_identidade_implantacao','desconhecido']){
  const r=rule(malote(o),now);a.equal(r.leitura,false);a.equal(r.espera,65000);a.equal(r.maxBytes,3200);
 }
 a.equal(rule('não é JSON',now).espera,65000);
});
test('não envia leitura vencida nem espera além da janela criptográfica',()=>{
 a.throws(()=>rule(malote('ler_contexto_recibo',now-1),now),/MALOTE_VENCIDO_OU_INVALIDO/);
 a.throws(()=>rule(malote('ler_contexto_recibo',now+300001),now),/MALOTE_VENCIDO_OU_INVALIDO/);
 a.match(source,/Document|docum|createObjectURL/);
 a.match(source,/d\.\?id|d\?\.id/);
 a.match(source,/ctMinhaCariocaPost!==true/);
 a.match(source,/session\(\)!==token\|\|document\.hidden/);
});
