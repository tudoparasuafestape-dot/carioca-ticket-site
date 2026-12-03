'use strict';
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs');
const crypto=require('node:crypto');
const html=fs.readFileSync(require('node:path').resolve('produtor-v2/index.html'),'utf8');
const vm=require('node:vm');
const src="// Candidato de homologação. Nenhum acionador e nenhuma gravação.\nfunction ctFinConsultaPorEventoCore_(q,d){\n  var eventRx=/^EVT-[A-Z0-9_-]{3,150}$/, prodRx=/^PROD-[A-Z0-9_-]{3,150}$/, userRx=/^USR-[A-Z0-9_-]{3,150}$/;\n  try{\n    if(!q || typeof q.sessao!=='string'||q.sessao.length<1||q.sessao.length>500||q.sessao!==q.sessao.trim()||\n       ![q.evento,q.produtor,q.usuario].every(function(v){return typeof v==='string';})||\n       !eventRx.test(q.evento)||!prodRx.test(q.produtor)||!userRx.test(q.usuario))return null;\n    var digest=/^[a-f\\d]{64}$/;\n    var chaveHash=d.hash(JSON.stringify([q.produtor,q.evento]));\n    if(!digest.test(chaveHash))return null;\n    var prop='CT_FIN_JANELA_EVENTO_V1_'+chaveHash, raw=d.prop(prop);\n    if(typeof raw!=='string'||raw.length>1800||!raw)return null;\n    var x=JSON.parse(raw);\n    if(!x||JSON.stringify(Object.keys(x).sort())!==JSON.stringify(['ato','digestResumo','evento','fim','geracao','inicio','organizacao','permissao','produtor','revisao','schema','usuario']))return null;\n    if(x.schema!=='CT_FIN_JANELA_EVENTO_V1'||x.evento!==q.evento||x.produtor!==q.produtor||x.usuario!==q.usuario||\n       typeof x.organizacao!=='string'||!/^ORG-[A-Z0-9_-]{3,150}$/.test(x.organizacao)||\n       typeof x.ato!=='string'||!/^FECHAMENTO-[A-Z0-9_-]{3,150}$/.test(x.ato)||\n       typeof x.revisao!=='string'||!/^CONFERENCIA-[a-f0-9]{64}$/.test(x.revisao)||\n       typeof x.permissao!=='string'||!/^EXIBICAO-[A-Z0-9_-]{6,150}$/.test(x.permissao)||\n       typeof x.geracao!=='string'||!/^GERACAO-PROD-[A-Z0-9_-]{6,80}$/.test(x.geracao)||\n       typeof x.digestResumo!=='string'||!digest.test(x.digestResumo)||\n       !Number.isSafeInteger(x.inicio)||!Number.isSafeInteger(x.fim)||x.inicio<=0||x.fim-x.inicio!==900000)return null;\n    var key=[x.organizacao,x.produtor,x.evento].join('|');\n    function ativa(){\n      var now=d.now();\n      return Number.isSafeInteger(now)&&now>=x.inicio&&now<x.fim&&d.prop(prop)===raw?x.geracao:null;\n    }\n    function linha(){\n      if(!ativa())return null;\n      var r=d.row(key);\n      if(!Array.isArray(r)||r.length!==24||typeof r[11]!=='string'||!r[11]||r[11].length>1024||\n         d.hash(r[11])!==x.digestResumo)return null;\n      var a=[key,x.organizacao,x.produtor,x.evento,x.usuario,x.ato,x.revisao,x.permissao,x.inicio,x.fim,'LIBERADA',r[11]];\n      var h=d.hash(JSON.stringify(a));\n      if(!digest.test(h))return null;\n      var b=a.concat([h,x.geracao,key,x.usuario,x.ato,x.revisao,x.permissao,x.inicio,x.fim,x.geracao,h,'LIBERADA']);\n      return JSON.stringify(r)===JSON.stringify(b)?h:null;\n    }\n    if(!ativa()||!d.titular(q))return null;\n    var antes=linha();\n    if(!antes)return null;\n    var out=d.resumo(q,ativa);\n    if(!out||out.ok!==true||out.produtorId!==q.produtor||out.eventoId!==q.evento||\n       out.vendas!=='CONFERIDAS'||out.detalhamento!=='TOTAL_APROVADO'||out.repasse!=='EM_REVISAO'||out.disponivelCentavos!==null)return null;\n    function grupo(g){\n      var k=['pedidos','ingressos','brutoCentavos'];\n      if(!g||!k.every(function(f){return Number.isSafeInteger(g[f])&&g[f]>=0;}))return null;\n      return {pedidos:g.pedidos,ingressos:g.ingressos,brutoCentavos:g.brutoCentavos};\n    }\n    var comercial=grupo(out.comercial),testes=grupo(out.testes),expirados=grupo(out.expirados);\n    if(!comercial||!testes||!expirados||expirados.brutoCentavos!==0||expirados.ingressos!==0||\n       (!comercial.brutoCentavos&&!testes.brutoCentavos)||\n       [comercial,testes].some(function(g){return g.brutoCentavos>0&&(!g.pedidos||!g.ingressos);}))return null;\n    if(!d.titular(q)||linha()!==antes)return null;\n    var restante=x.fim-d.now();\n    if(!Number.isSafeInteger(restante)||restante<=0||restante>900000||!ativa())return null;\n    return {ok:true,produtorId:q.produtor,eventoId:q.evento,vendas:'CONFERIDAS',detalhamento:'TOTAL_APROVADO',\n      repasse:'EM_REVISAO',disponivelCentavos:null,exibicaoRestanteMs:restante,comercial:comercial,testes:testes,expirados:expirados};\n  }catch(_){return null;}\n}\n\nfunction ctFinConsultaPorEvento_(sessao,produtor,evento,usuario,livro){\n  try{\n    var props=PropertiesService.getScriptProperties();\n    // Bloqueio por padrão; habilitar o leitor não libera nenhum evento sozinho.\n    if(props.getProperty('CT_FIN_LEITOR_POR_EVENTO_V1')!=='HABILITADO')return null;\n    var cfg=ctExigirAmbienteOperacional_('Leitura isolada de fechamento por evento');\n    if(!cfg||!livro||cfg.planilhaId!==livro.getId())return null;\n    var cols=['CHAVE','ORGANIZACAO','PRODUTOR','EVENTO','USUARIO','ATO','REVISAO','PERMISSAO','INICIO_MS','FIM_MS','ESTADO','RESUMO','SHA256','GERACAO_ATIVA','CHAVE','USUARIO','ATO','REVISAO','PERMISSAO','INICIO_MS','FIM_MS','GERACAO','HASH_LINHA','ESTADO'];\n    function hash(s){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8)\n      .map(function(n){return (n&255).toString(16).padStart(2,'0');}).join('');}\n    var op={usuarioId:usuario,sessoesGid:1205899064,usuariosGid:315609206,produtorUsuariosGid:990903224,\n      produtorEventosGid:1031852412,modo:'PRODUTOR_TITULAR_V1'};\n    function autorizar(w,o,t,e,p){\n      if(!o||o.usuarioId!==usuario||t!==sessao||e!==evento||p!==produtor)return null;\n      var a=ctFechamentoSessaoSomenteLeitura_(w,o,t,e,p,{\n        hash:function(s){return ct2AuthSha256Hex_(s);},\n        politica:function(s,u,n){return ctAuthSessaoSeguraAvaliar_(s,u,n);},\n        modulos:function(m){return ctPerfisAcessoConsolidarModulos(m);},\n        agora:function(){return new Date();}\n      });\n      return a&&a.usuarioId===usuario&&a.perfil==='PRODUTOR_TITULAR'?a:null;\n    }\n    function row(key){\n      var sh=livro.getSheetByName('CT_FIN_INDICE_FECHAMENTOS_EVENTO');\n      if(!sh||sh.getSheetId()!==2026120201||sh.getLastColumn()!==24)return null;\n      var last=sh.getLastRow();\n      if(!Number.isSafeInteger(last)||last<2||last>50001||JSON.stringify(sh.getRange(1,1,1,24).getValues()[0])!==JSON.stringify(cols))return null;\n      function hits(col){return sh.getRange(2,col,last-1,1).createTextFinder(key).matchEntireCell(true).matchCase(true).useRegularExpression(false).findAll();}\n      var a=hits(1),b=hits(15);\n      if(!a||!b||a.length!==1||b.length!==1||a[0].getRow()!==b[0].getRow())return null;\n      var range=sh.getRange(a[0].getRow(),1,1,24);\n      if(range.getFormulas()[0].some(function(v){return v!=='';}))return null;\n      return range.getValues()[0];\n    }\n    return ctFinConsultaPorEventoCore_({sessao:sessao,produtor:produtor,evento:evento,usuario:usuario},{\n      hash:hash,now:function(){return Date.now();},row:row,\n      prop:function(k){return props.getProperty('CT_FIN_LEITOR_POR_EVENTO_V1')==='HABILITADO'?props.getProperty(k):null;},\n      titular:function(){return !!autorizar(function(){return livro;},op,sessao,evento,produtor);},\n      resumo:function(q,ativa){\n        return ctResumoEventoOficialCore_(q.sessao,q.produtor,q.evento,{\n          script:function(){return ScriptApp.getScriptId();},\n          getAmbiente:function(){return ctExigirAmbienteOperacional_('Consulta autorizada de fechamento; sem repasse');},\n          getAtivacao:ativa,\n          geracaoPorEvento:true,\n          abrir:function(id){return id===livro.getId()?livro:null;},\n          agora:function(){return new Date();},\n          hashToken:function(s){return ct2AuthSha256Hex_(s);},\n          hashLinha:hash,\n          autorizar:function(w,o,t,e,p){return ativa()?autorizar(w,o,t,e,p):null;}\n        });\n      }\n    });\n  }catch(_){return null;}\n}\n";
const official="function ctResumoEventoOficialCore_(sessao,produtor,evento,d){\n  var script='QA-SEM-PROJETO-REAL';\n  var idLivro='QA-SEM-PLANILHA-REAL';\n  var gid=2026120201, nome='CT_FIN_INDICE_FECHAMENTOS_EVENTO';\n  var sessGid=1205899064, usrGid=315609206, pUsrGid=990903224, pEvtGid=1031852412;\n  var head=['CHAVE','ORGANIZACAO','PRODUTOR','EVENTO','USUARIO','ATO','REVISAO','PERMISSAO','INICIO_MS','FIM_MS','ESTADO','RESUMO','SHA256',\n    'GERACAO_ATIVA','CHAVE','USUARIO','ATO','REVISAO','PERMISSAO','INICIO_MS','FIM_MS','GERACAO','HASH_LINHA','ESTADO'];\n  function id(p,x){return typeof x==='string'&&x.indexOf(p)===0&&/^[A-Z0-9_-]{6,155}$/.test(x);}\n  function n(x){return Number.isSafeInteger(x)&&x>=0;}\n  function estado(ok){return ok?{ok:true,produtorId:produtor,eventoId:evento,vendas:'EM_REVISAO',repasse:'EM_REVISAO',disponivelCentavos:null}:{ok:false};}\n  function certo(x){if(!x)throw Error('FONTE_INDISPONIVEL');}\n  function iguais(a,b){return JSON.stringify(a)===JSON.stringify(b);}\n  function achados(a,col,k){\n    var ult=a.getLastRow();certo(n(ult)&&ult<=50001);\n    if(ult<2)return [];\n    var r=a.getRange(2,col,ult-1,1).createTextFinder(k).matchEntireCell(true).matchCase(true).useRegularExpression(false).findAll();\n    certo(Array.isArray(r)&&r.length<=30);\n    var linhas=r.map(function(h){var i=h.getRow();certo(i>=2&&i<=ult);return i;});\n    certo(new Set(linhas).size===linhas.length);\n    return linhas;\n  }\n  try{\n    if(typeof sessao!=='string'||!sessao||sessao.length>500||sessao.trim()!==sessao||\n      !id('PROD-',produtor)||!id('EVT-',evento))return estado(false);\n    var ativa=d.getAtivacao();\n    if(typeof ativa!=='string'||!/^GERACAO-PROD-[A-Z0-9_-]{6,80}$/.test(ativa)||d.script()!==script)return estado(false);\n    var amb=d.getAmbiente();\n    if(!amb||amb.planilhaId!==idLivro)return estado(false);\n    var wb=d.abrir(idLivro);certo(wb&&wb.getId()===idLivro&&wb.getSpreadsheetTimeZone()==='America/Sao_Paulo');\n    function aba(t,g){var a=wb.getSheetByName(t);certo(a&&a.getSheetId()===g);return a;}\n    function auth(){\n      if(d.getAtivacao()!==ativa)return null;\n      var h=d.hashToken(sessao);\n      if(typeof h!=='string'||!/^[0-9a-f]{64}$/.test(h))return null;\n      var s=aba('CT2_SESSOES',sessGid), hdr=s.getRange(1,1,1,16).getValues()[0];\n      function col(v){var i=hdr.indexOf(v);certo(i>=0&&hdr.lastIndexOf(v)===i);return i;}\n      var c=col('TOKEN_HASH'),u=col('USUARIO_ID'), ss=achados(s,c+1,h);\n      if(ss.length!==1)return null;\n      var v=s.getRange(ss[0],1,1,16).getValues()[0], uid=v[u];\n      if(v[c]!==h||!id('USR-',uid))return null;\n      var a=d.autorizar(function(){return wb;},{usuarioId:uid,sessoesGid:sessGid,usuariosGid:usrGid,\n        produtorUsuariosGid:pUsrGid,produtorEventosGid:pEvtGid,modo:'PRODUTOR_TITULAR_V1'},sessao,evento,produtor);\n      if(!a||a.usuarioId!==uid||a.perfil!=='PRODUTOR_TITULAR')return null;\n      var o=aba('CT_ORGANIZACAO_PRODUTORES',1777000102);\n      certo(iguais(o.getRange(1,1,1,8).getValues()[0],['VINCULO_ID','ORGANIZACAO_ID','PRODUTOR_ID','PAPEL','STATUS','CRIADO_EM','ATUALIZADO_EM','VERSAO']));\n      var atuais=achados(o,3,produtor).map(function(i){return o.getRange(i,1,1,8).getValues()[0];});\n      if(atuais.some(function(r){return r[2]!==produtor;}))return null;\n      var ativos=atuais.filter(function(r){return r[4]==='ATIVO';});\n      if(ativos.length!==1||ativos[0][3]!=='PRODUTOR'||!id('ORG-',ativos[0][1]))return null;\n      return {uid:uid,chave:[ativos[0][1],produtor,evento].join('|'),vinculo:ativos[0].slice(0,5),versao:ativos[0][7]};\n    }\n    var quem=auth();if(!quem)return estado(false);\n    var a=aba(nome,gid);\n    function geracao(){\n      if(d.geracaoPorEvento!==true){\n      return iguais(a.getRange(1,1,1,24).getValues()[0],head)&&a.getRange(2,14,1,1).getValue()===ativa&&d.getAtivacao()===ativa;\n      }\n      if(!iguais(a.getRange(1,1,1,24).getValues()[0],head)||d.getAtivacao()!==ativa)return false;\n      var dados=achados(a,1,quem.chave), decisoes=achados(a,15,quem.chave);\n      return dados.length===1&&decisoes.length===1&&dados[0]===decisoes[0]&&\n        a.getRange(dados[0],14,1,1).getValue()===ativa&&d.getAtivacao()===ativa;\n    }\n    function linha(){\n      if(!geracao())return null;\n      var r=achados(a,1,quem.chave);\n      if(r.length!==1)return null;\n      var v=a.getRange(r[0],1,1,13).getValues()[0];\n      if(v[0]!==quem.chave||[v[1],v[2],v[3]].join('|')!==quem.chave||v[4]!==quem.uid||\n        !id('FECHAMENTO-',v[5])||!/^CONFERENCIA-[a-f0-9]{64}$/.test(v[6])||!id('EXIBICAO-',v[7])||\n        !n(v[8])||!n(v[9])||v[10]!=='LIBERADA'||typeof v[11]!=='string'||v[11].length>1024||\n        d.hashLinha(JSON.stringify(v.slice(0,12)))!==v[12])return null;\n      return v;\n    }\n    function decisao(v){\n      if(!geracao())return false;\n      var r=achados(a,15,quem.chave);\n      return r.length===1&&iguais(a.getRange(r[0],15,1,10).getValues()[0],\n        [v[0],v[4],v[5],v[6],v[7],v[8],v[9],ativa,v[12],'LIBERADA']);\n    }\n    var v=linha(), w=v?linha():null, conf=!!(w&&iguais(v,w)&&decisao(w)&&geracao());\n    var fim=auth();if(!fim||!iguais(quem,fim))return estado(false);\n    var agora=d.agora().getTime();\n    if(!conf||!n(agora)||!(w[8]<=agora&&agora<w[9]))return estado(true);\n    var x=JSON.parse(w[11]), grupos=['vendas','testes','expirados'], ks=['pedidos','ingressos','brutoCentavos'];\n    if(!x||!iguais(Object.keys(x),grupos)||!grupos.every(function(k){return x[k]&&iguais(Object.keys(x[k]),ks)&&ks.every(function(c){return n(x[k][c]);});})||\n      x.expirados.ingressos!==0||x.expirados.brutoCentavos!==0||(!x.vendas.brutoCentavos&&!x.testes.brutoCentavos)||\n      ['vendas','testes'].some(function(k){return x[k].brutoCentavos>0&&(!x[k].pedidos||!x[k].ingressos);}))return estado(true);\n    var r=estado(true);r.vendas='CONFERIDAS';r.detalhamento='TOTAL_APROVADO';\n    r.comercial=x.vendas;r.testes=x.testes;r.expirados=x.expirados;return r;\n  }catch(_){return estado(false);}\n}\n";
const project=/var script='([^']+)'/.exec(official)[1], bookId=/var idLivro='([^']+)'/.exec(official)[1];
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const headers=['CHAVE','ORGANIZACAO','PRODUTOR','EVENTO','USUARIO','ATO','REVISAO','PERMISSAO','INICIO_MS','FIM_MS','ESTADO','RESUMO','SHA256','GERACAO_ATIVA','CHAVE','USUARIO','ATO','REVISAO','PERMISSAO','INICIO_MS','FIM_MS','GERACAO','HASH_LINHA','ESTADO'];
function montar(deployed=official){
 let now=1796280000000, registros=[headers],props=new Map([['CT_FIN_LEITOR_POR_EVENTO_V1','HABILITADO']]);
 const sessions=new Map(), rowsWithFormula=new Set(), cont={queries:0,finds:0,resumos:0};
 const livro={getId:()=>bookId,getSpreadsheetTimeZone:()=> 'America/Sao_Paulo',getSheetByName:n=>{if(n==='CT2_SESSOES')return tabs.sessao;if(n==='CT_ORGANIZACAO_PRODUTORES')return tabs.organizacao;assert.equal(n,'CT_FIN_INDICE_FECHAMENTOS_EVENTO');cont.queries++;return sh;}};
 const sh={getSheetId:()=>2026120201,getLastColumn:()=>24,getLastRow:()=>registros.length,getRange:(row,col,n,w)=>{
  assert.ok(row>=1&&col>=1&&row+n-1<=registros.length);
  if(w===1){
   assert.ok(col===1||col===14||col===15);let exact=false,sensitive=false,regex=false;
   return {getValue:()=>registros[row-1][col-1],createTextFinder(k){return {matchEntireCell(v){exact=v;return this},matchCase(v){sensitive=v;return this},useRegularExpression(v){regex=v;return this},
    findAll(){assert.ok(exact&&sensitive&&!regex);cont.finds++;return registros.slice(row-1,row-1+n).flatMap((r,i)=>r[col-1]===k?[{getRow:()=>i+row}]:[]);}
   }}};
  }
  assert.equal(n,1);return {getValues:()=>[registros[row-1].slice(col-1,col-1+w)],getFormulas:()=>[
   Array.from({length:24},(_,i)=>i===0&&rowsWithFormula.has(row)?'=1':'')
  ]};
 }};
 const allSession=[['TOKEN_HASH','USUARIO_ID',...Array(14).fill('')]], allOrg=[['VINCULO_ID','ORGANIZACAO_ID','PRODUTOR_ID','PAPEL','STATUS','CRIADO_EM','ATUALIZADO_EM','VERSAO']];
 function tab(gid,m){return {getSheetId:()=>gid,getLastRow:()=>m.length,getRange:(r,c,n,w)=>({
  getValues:()=>m.slice(r-1,r-1+n).map(v=>v.slice(c-1,c-1+w)),
  createTextFinder(k){return {matchEntireCell(){return this},matchCase(){return this},useRegularExpression(){return this},
    findAll:()=>m.slice(r-1,r-1+n).flatMap((v,i)=>v[c-1]===k?[{getRow:()=>i+r}]:[])};}
 })};}
 const tabs={sessao:tab(1205899064,allSession),organizacao:tab(1777000102,allOrg)};
 function criar(l, ativo=true){
  const q={produtor:'PROD-MODELO-'+l,evento:'EVT-MODELO-'+l,usuario:'USR-MODELO-'+l,sessao:'SESSAO-'+l};
  const x={schema:'CT_FIN_JANELA_EVENTO_V1',organizacao:'ORG-MODELO-'+l,produtor:q.produtor,evento:q.evento,usuario:q.usuario,ato:'FECHAMENTO-MODELO-'+l,permissao:'EXIBICAO-MODELO-'+l,revisao:'CONFERENCIA-'+hash('REV-'+l),geracao:'GERACAO-PROD-MODELO-'+l,inicio:now-900,fim:now+899100,digestResumo:null};
  const data=JSON.stringify({vendas:{pedidos:2,ingressos:3,brutoCentavos:l==='UM'?3200:5100},testes:{pedidos:1,ingressos:1,brutoCentavos:600},expirados:{pedidos:1,ingressos:0,brutoCentavos:0}});x.digestResumo=hash(data);
  allSession.push([hash(q.sessao),q.usuario,...Array(14).fill('')]);allOrg.push(['VINCULO-'+l,x.organizacao,q.produtor,'PRODUTOR','ATIVO','','',1]);
  const key=[x.organizacao,q.produtor,q.evento].join('|'), first=[key,x.organizacao,q.produtor,q.evento,q.usuario,x.ato,x.revisao,x.permissao,x.inicio,x.fim,'LIBERADA',data];
  const sha=hash(JSON.stringify(first));
  const row=first.concat([sha,x.geracao,key,q.usuario,x.ato,x.revisao,x.permissao,x.inicio,x.fim,x.geracao,sha,'LIBERADA']);registros.push(row);
  if(ativo)props.set('CT_FIN_JANELA_EVENTO_V1_'+hash(JSON.stringify([q.produtor,q.evento])),JSON.stringify(x));sessions.set(q.sessao,q);return {...q,row,x};
 }
 const ctx=vm.createContext({Date:class extends Date{constructor(...v){super(...(v.length?v:[now]));}static now(){return now}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)??null})},
  ctExigirAmbienteOperacional_:()=>({planilhaId:livro.getId()}),ScriptApp:{getScriptId:()=>project},
  Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},computeDigest:(_a,s)=>Array.from(Buffer.from(hash(s),'hex'))},
  ct2AuthSha256Hex_:hash,ctFechamentoSessaoSomenteLeitura_:(w,op,t,e,p)=>{
   assert.equal(w(),livro);const q=sessions.get(t);return q&&q.usuario===op.usuarioId&&q.evento===e&&q.produtor===p?
    {usuarioId:q.usuario,perfil:'PRODUTOR_TITULAR'}:null;
  },
 });
 vm.runInContext(src+'\n'+deployed,ctx);
 const real=ctx.ctResumoEventoOficialCore_;
 ctx.ctResumoEventoOficialCore_=(...a)=>{cont.resumos++;return real(...a)};
 const ask=(q,b=livro)=>JSON.parse(JSON.stringify(ctx.ctFinConsultaPorEvento_(q.sessao,q.produtor,q.evento,q.usuario,b)));
 return {criar,ask,props,registros,sessions,rowsWithFormula,cont,avancar:v=>{now=v;}};
}

const prod='PROD-MODELO-UM', p2='PROD-MODELO-DOIS', a='EVT-MODELO-UM', pend='EVT-MODELO-PENDENTE', b='EVT-MODELO-DOIS';
const origin='http://portal.hml.test';
const method='ctResumoVendasEventoPortalV2PROD';
const names={[a]:'Evento fictício A',[pend]:'Evento fictício em revisão',[b]:'Evento fictício B'};
let browser;
before(async()=>{browser=await chromium.launch({headless:true,});});
after(async()=>{await browser?.close();});
async function scenario(run,{viewport={width:390,height:844}, producer=prod}={}){
 const fixture=montar(), A=fixture.criar('UM'), B=fixture.criar('DOIS'), P=fixture.criar('PENDENTE',false);
 const token=crypto.randomUUID(), context=await browser.newContext({viewport,serviceWorkers:'block'});
 const page=await context.newPage(), calls=[],errors=[];
 const flags={revoked:false,wrong:false,bad:false,delay:0,expired:false};
 const owned=producer===prod?[a,pend]:[b];
 page.on('pageerror',e=>errors.push(e.message));
 const buttons={select:page.locator('#eventSelect'),query:page.getByRole('button',{name:'Consultar resumo'}),hide:page.getByRole('button',{name:'Ocultar valores'}),values:page.locator('#ctFinValores'),status:page.locator('#ctFinEstado')};
 await context.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin===origin){
   if(u.pathname==='/produtor-v2/')return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
   return route.fulfill({status:404,body:''});
  }
  if(u.origin!=='https://script.google.com' || route.request().method()!=='POST')return route.abort();
  const data=new URLSearchParams(route.request().postData()), m=data.get('metodo'), args=JSON.parse(data.get('argsJson'));
  assert.equal(data.get('ctMinhaCariocaAction'),'portalRpc');
  const id=data.get('ctMinhaCariocaRequestId');
  assert.match(id,/^CTPORTAL-/);
  const aut=args[0]===token, own=aut&&args[1]===producer&&owned.includes(args[2]);
  let r={};
  if(m==='ctPortalProdutorRestaurarSessaoIsoladaPROD') {
   r={autenticado:aut,usuario:{nome:'Titular fictício'},produtores:[{id:producer,nomeFantasia:'Produtor fictício',eventos:[],catalogoEventosPendente:true}]};
  } else if(m==='ctPortalProdutorCarregarCatalogoEventosPROD'){
   r={autenticado:aut,autorizado:aut&&args[1]===producer,sucesso:true,eventos:owned.map(id=>({id,nome:names[id]}))};
  } else if(m==='ctPortalProdutorCarregarPainelIsoladoPROD'){
   r={autenticado:aut,autorizado:own,sucesso:own,painel:own?{evento:{nome:names[args[2]]},resumo:{}}:null};
  } else if(m===method){
   const [,p,e]=args;
   calls.push({p,e,argumentCount:args.length});
   const estado={ok:true,produtorId:p,eventoId:e,vendas:'EM_REVISAO',repasse:'EM_REVISAO',disponivelCentavos:null};
   const local=e===a?A:e===b?B:P;
   if(!own)r={ok:false};
   else if(flags.wrong){const other=local===A?B:A;r=fixture.ask({...other,sessao:local.sessao})||{ok:false};}
   else if(flags.revoked){fixture.sessions.delete(local.sessao);r=fixture.ask(local)||{ok:false};}
   else{
     if(flags.expired)fixture.avancar(local.x.fim);
     r=fixture.ask(local)||estado;
     if(flags.bad && r.comercial)r.comercial.brutoCentavos='invalido';
   }
   if(flags.delay)await new Promise(resolve=>setTimeout(resolve,flags.delay));
  }
  const msg=JSON.stringify({ctMinhaCariocaPost:true,id,ok:true,resultado:r}).replaceAll('<','\\u003c');
  await route.fulfill({status:200,contentType:'text/html',body:`<script>parent.postMessage(${msg},'${origin}')</script>`}).catch(e=>{if(!/Target closed|Route is already handled|context or browser has been closed/.test(e.message))throw e;});
 });
 await page.addInitScript(({token,origin})=>{if(location.origin===origin)sessionStorage.setItem('CT_PORTAL_PRODUTOR_PROD_SESSION_V1',JSON.stringify({token,expiraEm:new Date(Date.now()+60000).toISOString()}))},{token,origin});
 try{
  await page.goto(origin+'/produtor-v2/',{waitUntil:'domcontentloaded'});
  await buttons.select.locator(`option[value="${owned[0]}"]`).waitFor({state:'attached'});
  assert.equal(await buttons.query.isVisible(),false);
  await buttons.select.selectOption(owned[0]);
  await buttons.query.waitFor();
  assert.equal(calls.length,0);
  await run({page,...buttons,calls,flags,context,fixture,A,B});
  assert.deepEqual(errors,[]);
 }finally{await context.close();}
}
async function state(x,re){await x.status.getByText(re).waitFor();}
test('mobile: consulta sob demanda, conciliação, testes separados, sem saldo, botão oculta',()=>scenario(async x=>{
 assert.equal(await x.hide.isVisible(),false);
 await x.query.click();await state(x,/autorizado para exibição/);
 const rows=await x.values.locator('dt,dd').allTextContents();
 assert.deepEqual(rows.map(s=>s.replace(/\u00a0/g,' ')),['Vendas a clientes','R$ 32,00','Pedidos de clientes','2','Ingressos de clientes','3','Compras de teste (fora das vendas)','R$ 6,00','Repasse','Em revisão']);
 assert.deepEqual(x.calls,[{p:prod,e:a,argumentCount:3}]);
 assert.equal(await x.values.evaluate(e=>e.getBoundingClientRect().right <= innerWidth),true);
 await x.hide.click();assert.equal(await x.values.textContent(),'');
}));
test('troca de evento: limpa e mostra Em revisão sem valores',()=>scenario(async x=>{
 await x.query.click();await state(x,/autorizado para exibição/);
 await x.select.selectOption(pend);await x.query.waitFor();assert.equal(await x.values.textContent(),'');
 await x.query.click();await state(x,/Em revisão/);assert.equal(await x.values.textContent(),'');
 assert.deepEqual(x.calls.map(x=>x.e),[a,pend]);
}));
test('resposta para outro evento não exibe valores; sessão revogada também não',()=>scenario(async x=>{
 assert.equal(await x.select.locator(`option[value="${b}"]`).count(),0);
 x.flags.wrong=true;await x.query.click();await state(x,/Não foi possível autorizar/);assert.equal(await x.values.textContent(),'');
 x.flags.wrong=false;x.flags.revoked=true;
 await x.query.click();await state(x,/Não foi possível autorizar/);assert.equal(await x.values.textContent(),'');
}));
test('resposta atrasada é descartada ao trocar evento',()=>scenario(async x=>{
 x.flags.delay=280;await x.query.click();await state(x,/Consultando/);
 await x.select.selectOption(pend);await x.query.waitFor();
 await x.page.waitForTimeout(420);
 assert.equal(await x.values.textContent(),'');assert.equal(await x.status.textContent(),'');
}));
test('outro titular em desktop só vê o próprio fechamento; sem detalhe não inventa taxa',()=>scenario(async x=>{
 assert.equal(await x.select.locator(`option[value="${a}"]`).count(),0);
 await x.query.click();await state(x,/autorizado para exibição/);
 assert.match((await x.values.textContent()).replace(/\u00a0/g,' '),/R\$ 51,00/);
 assert.doesNotMatch(await x.values.textContent(),/Taxas|32,00/);
},{producer:p2,viewport:{width:1440,height:900}}));
test('payload com agregado inválido não exibe detalhe nem saldo',()=>scenario(async x=>{
 x.flags.bad=true;await x.query.click();await state(x,/Não foi possível confirmar/);
 assert.equal(await x.values.textContent(),'');
}));
test('sair limpa os valores da página',()=>scenario(async x=>{
 await x.query.click();await state(x,/autorizado para exibição/);
 await x.page.locator('#logoutButton').click();
 assert.equal(await x.values.textContent(),'');
 assert.equal(await x.query.isVisible(),false);
}));
test('sair durante consulta descarta o retorno tardio',()=>scenario(async x=>{
 x.flags.delay=280;await x.query.click();await state(x,/Consultando/);
 await x.page.locator('#logoutButton').click();await x.page.waitForTimeout(405);
 assert.equal(await x.values.textContent(),'');
 assert.equal(await x.query.isVisible(),false);
}));

test('fim da autorização faz o Portal voltar a Em revisão sem valores',()=>scenario(async x=>{
 await x.query.click();await state(x,/autorizado para exibição/);assert.notEqual(await x.values.textContent(),'');
 x.flags.expired=true;await x.query.click();await state(x,/Em revisão/);assert.equal(await x.values.textContent(),'');
}));


const security=vm.runInNewContext("// Laboratório: não registra rotas nem escreve no Apps Script ou na planilha.\n// Entrada \"ctx\" é exclusivamente obtida no servidor, nunca a partir do formulário.\n// O persistidor futuro deve usar compare-and-swap sobre a revisão, o grant e a auditoria.\nfunction ctFinDecisaoExibicaoMaster_(entrada, ctx, hash) {\n  const erro = codigo => ({ok:false,codigo});\n  const seguro = (v,r) => typeof v === 'string' && r.test(v);\n  try {\n    const {ator, revisao, janela, agora, anterior} = ctx;\n    if (!ator || ator.perfil !== 'MASTER' || ator.ativo !== true ||\n        !seguro(ator.id,/^USR-[A-Z0-9_-]{3,150}$/)) return erro('SEM_ACESSO');\n    if (!entrada || !['AUTORIZAR','REVOGAR'].includes(entrada.acao) ||\n        !seguro(entrada.idempotencia,/^[A-Za-z0-9_-]{16,80}$/) ||\n        !seguro(entrada.evento,/^EVT-[A-Z0-9_-]{3,150}$/) ||\n        !seguro(entrada.produtor,/^PROD-[A-Z0-9_-]{3,150}$/) ||\n        !Number.isSafeInteger(agora) || agora <= 0 || agora > Number.MAX_SAFE_INTEGER-900000) return erro('PEDIDO_INVALIDO');\n\n    const janelaAlvo = entrada.janelaAlvo;\n    if (entrada.acao === 'AUTORIZAR' && (janelaAlvo != null || entrada.confirmarExibicao !== true ||\n        !seguro(entrada.revisao,/^CONFERENCIA-[a-f0-9]{64}$/) ||\n        !seguro(entrada.digestResumo,/^[a-f0-9]{64}$/))) return erro('CONFIRMACAO_INVALIDA');\n    if (entrada.acao === 'REVOGAR' && !seguro(janelaAlvo,/^EXIBICAO-[A-Z0-9_-]{6,150}$/)) return erro('JANELA_INVALIDA');\n\n    const chave = hash(JSON.stringify([entrada.produtor,entrada.evento]));\n    const assinatura = hash(JSON.stringify([ator.id,entrada.acao,chave,entrada.idempotencia,\n      entrada.revisao ?? null,entrada.digestResumo ?? null,janelaAlvo ?? null]));\n    if (![chave,assinatura].every(h=>seguro(h,/^[a-f0-9]{64}$/))) return erro('PEDIDO_INVALIDO');\n    if (anterior) {\n      return anterior.assinatura === assinatura\n        ? {ok:true,codigo:'JA_REGISTRADA',gravar:false}\n        : erro('CONFLITO_PEDIDO');\n    }\n\n    const valorEsperado = janela == null ? null : JSON.stringify(janela);\n    let proximaJanela = null, alvo;\n    if (entrada.acao === 'REVOGAR') {\n      if (!janela || janela.evento !== entrada.evento || janela.produtor !== entrada.produtor ||\n          janela.permissao !== janelaAlvo) return erro('JANELA_ALTERADA');\n      // Revogação não depende do fechamento continuar válido nem da janela estar no prazo.\n      alvo = janela;\n    } else {\n      if (janela && (!Number.isSafeInteger(janela.fim) || janela.fim > agora)) return erro('JANELA_EXISTENTE');\n      if (!revisao || revisao.estado !== 'CONFERIDA' || revisao.atual !== true ||\n          revisao.completa !== true || revisao.evento !== entrada.evento ||\n          revisao.produtor !== entrada.produtor || revisao.revisao !== entrada.revisao ||\n          !seguro(revisao.organizacao,/^ORG-[A-Z0-9_-]{3,150}$/) ||\n          !seguro(revisao.usuario,/^USR-[A-Z0-9_-]{3,150}$/) ||\n          revisao.titularAtivo !== true || revisao.digestResumo !== entrada.digestResumo ||\n          !seguro(revisao.ato,/^FECHAMENTO-[A-Z0-9_-]{3,150}$/) ||\n          !seguro(revisao.geracao,/^GERACAO-PROD-[A-Z0-9_-]{6,80}$/)) return erro('REVISAO_NAO_DISPONIVEL');\n      proximaJanela = {\n        schema:'CT_FIN_JANELA_EVENTO_V1', evento:revisao.evento, produtor:revisao.produtor,\n        usuario:revisao.usuario, organizacao:revisao.organizacao, ato:revisao.ato,\n        revisao:revisao.revisao, permissao:'EXIBICAO-'+assinatura.toUpperCase(),\n        geracao:revisao.geracao, digestResumo:revisao.digestResumo, inicio:agora, fim:agora+900000\n      };\n      alvo = proximaJanela;\n    }\n    return {\n      ok:true,codigo:'PRONTA_PARA_GRAVAR',gravar:true,\n      chave:'CT_FIN_JANELA_EVENTO_V1_'+chave, valorEsperado, proximaJanela,\n      revisarAntesDeGravar:proximaJanela===null ? null : {\n        revisao:alvo.revisao,digestResumo:alvo.digestResumo,geracao:alvo.geracao,\n        usuario:alvo.usuario,organizacao:alvo.organizacao,ato:alvo.ato\n      },\n      auditoria:{assinatura,idempotencia:entrada.idempotencia,acao:entrada.acao,\n        ator:ator.id,evento:alvo.evento,produtor:alvo.produtor,usuario:alvo.usuario,\n        organizacao:alvo.organizacao,ato:alvo.ato,revisao:alvo.revisao,\n        digestResumo:alvo.digestResumo,permissao:alvo.permissao,registradaEm:agora}\n    };\n  } catch (_) { return erro('CONTEXTO_INDISPONIVEL'); }\n}\n\n// Serviço de laboratório. \"d\" é injetado no servidor, não pelo cliente.\n// transacao() deve serializar por evento e confirmar a autorização e o registro\n// de auditoria juntos; se não puder, a implementação não deve habilitar esta rota.\nfunction ctFinOperarExibicaoMasterLab_(sessao, entrada, d) {\n  const erro = codigo => ({ok:false,codigo});\n  try {\n    if (d.ambiente() !== 'HML_ISOLADA' || d.habilitada() !== true) return erro('INDISPONIVEL');\n    if (typeof sessao !== 'string' || !sessao || sessao.length > 500 || sessao !== sessao.trim()) return erro('SEM_ACESSO');\n    if (!entrada || typeof entrada.produtor !== 'string' || typeof entrada.evento !== 'string' ||\n        !/^PROD-[A-Z0-9_-]{3,150}$/.test(entrada.produtor) ||\n        !/^EVT-[A-Z0-9_-]{3,150}$/.test(entrada.evento) ||\n        typeof entrada.idempotencia !== 'string' ||\n        !/^[A-Za-z0-9_-]{16,80}$/.test(entrada.idempotencia)) return erro('PEDIDO_INVALIDO');\n\n    const escopo=d.hash(JSON.stringify([entrada.produtor,entrada.evento]));\n    if (typeof escopo !== 'string' || !/^[a-f0-9]{64}$/.test(escopo)) return erro('INDISPONIVEL');\n    const resultado=d.transacao(escopo, function(tx) {\n      const ator=d.autorizarMaster(sessao);\n      if (!ator || ator.perfil !== 'MASTER' || ator.ativo !== true) return erro('SEM_ACESSO');\n      const decisao=ctFinDecisaoExibicaoMaster_(entrada,{\n        ator,agora:d.agora(),revisao:entrada.acao==='AUTORIZAR'?tx.revisaoAtual():null,\n        janela:tx.janelaAtual(),anterior:tx.auditoriaPorId(entrada.idempotencia)\n      },d.hash);\n      if (!decisao.gravar) return {ok:decisao.ok,codigo:decisao.codigo};\n      if (d.habilitada()!==true || d.ambiente()!=='HML_ISOLADA') return erro('INDISPONIVEL');\n      const atual=d.autorizarMaster(sessao);\n      if (!atual || atual.id!==ator.id || atual.perfil!=='MASTER' || atual.ativo!==true) return erro('SEM_ACESSO');\n      if (!tx.gravarSeAtual(decisao)) return erro('ESTADO_ALTERADO');\n      return {ok:true,codigo:entrada.acao==='AUTORIZAR'?'EXIBICAO_AUTORIZADA':'EXIBICAO_REVOGADA'};\n    });\n    return resultado || erro('INDISPONIVEL');\n  } catch (_) { return erro('INDISPONIVEL'); }\n}\n\n// Gerador de lote apenas. Nenhuma chamada à API e nenhum acesso a planilha.\nfunction ctFinMontarLoteExibicaoHml_(decisao, local, hash) {\n  if (!decisao || decisao.gravar !== true || !decisao.auditoria ||\n      !/^CT_FIN_JANELA_EVENTO_V1_[a-f0-9]{64}$/.test(decisao.chave) ||\n      !local || local.ambiente !== 'HML_ISOLADA') return null;\n  const {janelaSheet,janelaRow,indiceSheet,indiceRow,auditoriaSheet}=local;\n  if (![janelaSheet,indiceSheet,auditoriaSheet].every(x=>Number.isSafeInteger(x)&&x>=0) ||\n      new Set([janelaSheet,indiceSheet,auditoriaSheet]).size!==3 ||\n      ![janelaRow,indiceRow].every(x=>Number.isSafeInteger(x)&&x>=2&&x<=50001)) return null;\n\n  const a=decisao.auditoria, j=decisao.proximaJanela;\n  if ((a.acao==='AUTORIZAR') !== !!j || !['AUTORIZAR','REVOGAR'].includes(a.acao)) return null;\n  const escopo=hash(JSON.stringify([a.produtor,a.evento]));\n  if ('CT_FIN_JANELA_EVENTO_V1_'+escopo !== decisao.chave ||\n      local.chaveJanela !== decisao.chave || local.chaveIndice !== [a.organizacao,a.produtor,a.evento].join('|')) return null;\n\n  const valor = v => v === null ? {} : {userEnteredValue:typeof v==='number'?{numberValue:v}:{stringValue:v}};\n  function linha(v){return {values:v.map(valor)};}\n  function editar(sheet,row,v){return {updateCells:{start:{sheetId:sheet,rowIndex:row-1,columnIndex:0},rows:[linha(v)],fields:'userEnteredValue'}};}\n  let indice;\n  if (j) {\n    const s=local.resumoCanonico;\n    if (typeof s!=='string'||!s||s.length>1024||hash(s)!==j.digestResumo) return null;\n    if (!['evento','produtor','organizacao','usuario','ato','revisao','permissao','digestResumo'].every(k=>a[k]===j[k])) return null;\n    const k=local.chaveIndice;\n    const base=[k,j.organizacao,j.produtor,j.evento,j.usuario,j.ato,j.revisao,j.permissao,j.inicio,j.fim,'LIBERADA',s];\n    const h=hash(JSON.stringify(base));\n    indice=base.concat([h,j.geracao,k,j.usuario,j.ato,j.revisao,j.permissao,j.inicio,j.fim,j.geracao,h,'LIBERADA']);\n  } else {\n    // Retira a projeção de exibição. Não altera o fechamento canônico, mantido em outra aba.\n    const anterior=local.indiceAtual;\n    if (!Array.isArray(anterior)||anterior.length!==24||anterior[0]!==local.chaveIndice||\n        anterior[7]!==a.permissao||anterior[14]!==local.chaveIndice||anterior[18]!==a.permissao) return null;\n    indice=Array(24).fill(null);\n    // Preserva as chaves para localizar a vaga reservada na próxima autorização.\n    indice[0]=indice[14]=local.chaveIndice;\n  }\n  const log=[escopo,a.idempotencia,a.assinatura,a.acao,a.ator,a.organizacao,a.produtor,a.evento,\n    a.usuario,a.ato,a.revisao,a.digestResumo,a.permissao,a.registradaEm];\n  return {requests:[editar(indiceSheet,indiceRow,indice),editar(janelaSheet,janelaRow,[decisao.chave,j?JSON.stringify(j):null]),\n    {appendCells:{sheetId:auditoriaSheet,rows:[linha(log)],fields:'userEnteredValue'}}],includeSpreadsheetInResponse:false};\n}\n"+'\n({operar:ctFinOperarExibicaoMasterLab_,lote:ctFinMontarLoteExibicaoHml_})');
function masterFixture(run){
 const journal=[];
 const ator={id:'USR-MASTER-FICTICIO',perfil:'MASTER',ativo:true};
 const now=1796280000000;
 const mockMasterSession=crypto.randomUUID();
 function act(model,acao,session,anterior,entrada){
  const key='CT_FIN_JANELA_EVENTO_V1_'+hash(JSON.stringify([model.produtor,model.evento]));
  const raw=()=>run.fixture.props.get(key);
  const before=raw()?JSON.parse(raw()):null;
  const revision={...model.x,estado:'CONFERIDA',atual:true,completa:true,titularAtivo:true};
  const command={acao,evento:model.evento,produtor:model.produtor,revisao:revision.revisao,digestResumo:revision.digestResumo,
      confirmarExibicao:true,idempotencia:anterior??crypto.randomUUID(),janelaAlvo:acao==='REVOGAR'?before?.permissao:null};
  return security.operar(session,entrada || command,{
    ambiente:()=> 'HML_ISOLADA',habilitada:()=>true,hash,agora:()=>now,
    autorizarMaster:s=>s===mockMasterSession?ator:null,
    transacao:(_key,exec)=>exec({
      revisaoAtual:()=>revision,janelaAtual:()=>before,auditoriaPorId:id=>journal.find(item=>item.idempotencia===id),
      gravarSeAtual(d){
        if(d.valorEsperado!==(raw()??null))return false;
        const i=run.fixture.registros.indexOf(model.row);
        if(i<1)return false;
        const requests=security.lote(d,{ambiente:'HML_ISOLADA',janelaSheet:4,janelaRow:i+1,indiceSheet:8,
          indiceRow:i+1,auditoriaSheet:9,chaveJanela:key,chaveIndice:model.row[0],resumoCanonico:model.row[11],indiceAtual:model.row},hash);
        assert.equal(requests.requests.length,3);
        const cells=rows=>Array.from(rows[0].values,v=>v.userEnteredValue?.stringValue??v.userEnteredValue?.numberValue??null);
        const [idx,projection,audit]=requests.requests;
        const row=cells(idx.updateCells.rows);
        const [,json]=cells(projection.updateCells.rows);
        const log=cells(audit.appendCells.rows);
        assert.equal(log[3],acao);assert.equal(log.includes(model.row[11]),false);
        model.row.splice(0,24,...row);
        if(json===null)run.fixture.props.delete(key);else run.fixture.props.set(key,json);
        journal.push(d.auditoria);
        return true;
      }
    })
  });
 }
 const a=run.A;
 run.fixture.props.delete('CT_FIN_JANELA_EVENTO_V1_'+hash(JSON.stringify([a.produtor,a.evento])));
 return {act,journal,mockMasterSession};
}
test('dois navegadores: Master autoriza e revoga, titular só consulta',()=>scenario(async x=>{
 const m=masterFixture(x), context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 const master=await context.newPage();
 await context.route('**/*',r=>r.abort());
 try{
   await x.query.click();await state(x,/Em revisão/);
   assert.equal(await x.values.textContent(),'');
   assert.equal(m.act(x.A,'AUTORIZAR',x.A.sessao).codigo,'SEM_ACESSO');
   assert.equal(m.journal.length,0);
   const model=x.A,key='CT_FIN_JANELA_EVENTO_V1_'+hash(JSON.stringify([model.produtor,model.evento]));
   const escopo={evento:model.evento,produtor:model.produtor};
   await master.exposeFunction('resumeFixture',()=>{
     const current=x.fixture.props.get(key);
     return {ok:true,...escopo,titular:'Titular fictício',revisao:model.x.revisao,digestResumo:model.x.digestResumo,
       estado:current?'LIBERADA':'CONFERIDA',permissao:current?JSON.parse(current).permissao:null};
   });
   await master.exposeFunction('operarFixture',p=>m.act(model,p.acao,m.mockMasterSession,null,p));
   await master.setContent('<main id="mount"></main>');
   await master.addScriptTag({content:"'use strict';\n// Componente de laboratório. Transporte e sessão devem ser fornecidos pelo Portal de HML.\nfunction montarExibicaoFinanceiraMaster(host, escopo, api) {\n  const doc=host.ownerDocument;\n  const el=(tag,text)=>{const x=doc.createElement(tag);if(text)x.textContent=text;return x;};\n  const panel=el('section');panel.className='note';\n  const heading=el('h3','Exibição do fechamento financeiro');\n  const help=el('p','Este controle não publica vendas nem autoriza repasse.');\n  const status=el('p');status.setAttribute('role','status');\n  const controls=el('div');controls.className='actions';\n  const refresh=el('button','Consultar revisão');refresh.type='button';refresh.className='btn';\n  panel.append(heading,help,status,refresh,controls);host.append(panel);\n  let seq=0;\n  const same=n=>n===seq&&panel.isConnected&&api.mesmoEvento(escopo);\n  const expected=r=>r?.ok===true&&r.evento===escopo.evento&&r.produtor===escopo.produtor;\n  refresh.onclick=async()=>{\n    const n=++seq;\n    if(!same(n))return;\n    controls.replaceChildren();refresh.disabled=true;\n    status.textContent='Consultando a revisão…';\n    try {\n      const r=await api.consultar(escopo);\n      if(!same(n))return;\n      if(!expected(r)) {status.textContent='Revisão indisponível.';return;}\n      if(r.estado!=='CONFERIDA'&&r.estado!=='LIBERADA'){status.textContent='Fechamento em revisão. Nada será exibido.';return;}\n      if(!/^CONFERENCIA-[a-f0-9]{64}$/.test(r.revisao)||\n         !/^[a-f0-9]{64}$/.test(r.digestResumo)||typeof r.titular!=='string'||!r.titular.trim()||r.titular.length>150||\n         (r.estado==='LIBERADA'&&!/^EXIBICAO-[A-Z0-9_-]{6,150}$/.test(r.permissao))){\n        status.textContent='Revisão indisponível.';return;\n      }\n      const open=r.estado==='LIBERADA';\n      const title=el('p','Titular: '+r.titular+' · Revisão: '+r.revisao.slice(-12));\n      const box=el('input');box.type='checkbox';\n      const label=el('label');label.append(box,open?' Confirmo revogar a exibição deste resumo.':' Confirmo exibir esta revisão somente a este titular, por 15 minutos.');\n      const action=el('button',open?'Revogar exibição':'Autorizar exibição');\n      action.type='button';action.className='btn gold';action.disabled=true;\n      status.textContent=open?'Resumo autorizado para exibição.':'Revisão conferida. Exibição ainda não autorizada.';\n      box.onchange=()=>{action.disabled=!box.checked;};\n      action.onclick=async()=>{\n        if(!same(n)||!box.checked||action.disabled)return;\n        action.disabled=true;box.disabled=true;refresh.disabled=true;\n        try {\n          const payload={...escopo,acao:open?'REVOGAR':'AUTORIZAR',idempotencia:api.novoPedido()};\n          if(open)payload.janelaAlvo=r.permissao;\n          else Object.assign(payload,{confirmarExibicao:true,revisao:r.revisao,digestResumo:r.digestResumo});\n          const out=await api.operar(payload);\n          if(!same(n))return;\n          status.textContent=out?.ok===true&&out.codigo===(open?'EXIBICAO_REVOGADA':'EXIBICAO_AUTORIZADA')\n            ? (open?'Exibição revogada para novas consultas.':'Exibição autorizada por 15 minutos, só para este titular.')\n            : 'Não foi possível confirmar o resultado. Consulte a revisão antes de tentar novamente.';\n        }catch(_){if(same(n))status.textContent='Não foi possível confirmar o resultado. Consulte a revisão antes de tentar novamente.';}\n        finally{if(same(n)){controls.replaceChildren();refresh.disabled=false;}}\n      };\n      controls.append(title,label,action);\n    } catch(_) {if(same(n))status.textContent='Revisão indisponível.';}\n    finally{if(same(n))refresh.disabled=false;}\n  };\n  return panel;\n}\n"});
   await master.evaluate((escopo)=>{ let i=0;
     montarExibicaoFinanceiraMaster(document.getElementById('mount'),escopo,{mesmoEvento:()=>true,
       consultar:window.resumeFixture,operar:window.operarFixture,novoPedido:()=> 'pedido-browser-master-'+(++i)});
   },escopo);
   const consultar=master.getByRole('button',{name:'Consultar revisão'});
   await consultar.click();
   const autorizar=master.getByRole('button',{name:'Autorizar exibição'});
   await autorizar.waitFor();
   assert.equal(await autorizar.isEnabled(),false);
   await master.getByRole('checkbox').check();await autorizar.click();
   await master.getByText(/Exibição autorizada por 15 minutos/).waitFor();
   await x.query.click();await state(x,/autorizado para exibição/);
   assert.notEqual(await x.values.textContent(),'');
   await consultar.click();
   await master.getByRole('checkbox').check();
   await master.getByRole('button',{name:'Revogar exibição'}).click();
   await master.getByText(/Exibição revogada para novas consultas/).waitFor();
   await x.query.click();await state(x,/Em revisão/);
   assert.equal(await x.values.textContent(),'');
   assert.equal(m.journal.length,2);
   assert.equal(x.fixture.ask(x.B).comercial.brutoCentavos,5100);
 } finally{await context.close();}
}));
