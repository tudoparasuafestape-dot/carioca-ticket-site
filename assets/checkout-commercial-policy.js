(function(root){
  'use strict';

  function number(v){
    var n=Number(v||0);
    return isFinite(n)?n:0;
  }

  function money(v){
    return number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  }

  function percent(v){
    var n=number(v);
    return n.toLocaleString('pt-BR',{maximumFractionDigits:2})+'%';
  }

  function present(resumo){
    resumo=resumo||{};
    var pagador=String(resumo.pagadorTaxa||'COMPRADOR').toUpperCase();
    var taxaPct=number(resumo.taxaCtPercentual);
    var taxaTotal=number(resumo.taxaCtTotal);
    var taxaComprador=number(resumo.taxaComprador);
    var taxaProdutor=number(resumo.taxaProdutor);
    var adicionais=number(resumo.adicionaisComprador);
    var fixa=resumo.taxaCtTipoCalculo==='FIXO_POR_INGRESSO';
    var pct=percent(taxaPct);
    var label='Taxa Carioca Ticket'+(fixa?'':' ('+pct+')');
    var note='';

    if(pagador==='PRODUTOR'){
      label+=' · paga pelo produtor';
      note=taxaTotal>0
        ?'O produtor absorve '+money(taxaProdutor||taxaTotal)+'. Nenhuma parte da taxa Carioca Ticket foi adicionada ao seu total.'
        :'Sem taxa adicional para o comprador.';
    }else if(pagador==='DIVIDIDA'){
      label='Sua parte da taxa Carioca Ticket'+(fixa?'':' ('+pct+')');
      note='Nesta venda, você paga '+money(taxaComprador)+' da taxa e o produtor absorve '+money(taxaProdutor||Math.max(0,taxaTotal-taxaComprador))+'.';
    }else{
      note=taxaComprador>0
        ?'A taxa Carioca Ticket está incluída no total a pagar.'
        :'Sem taxa adicional para o comprador.';
    }

    if(adicionais>0){
      note+=' Encargos adicionais, quando aplicáveis, são informados separadamente.';
    }

    return {
      label:label,
      note:note,
      infoTitle:'Sobre a taxa Carioca Ticket',
      infoText:'Esta taxa remunera a tecnologia e a operação da plataforma para processar a venda, emitir e validar ingressos. O valor da taxa e quem a paga seguem a condição comercial vigente.',
      pagador:pagador,
      percentual:taxaPct,
      fixa:fixa
    };
  }

  // Validate the display contract, never calculate or supply the charge authority.
  function validQuote(response,expectedSubtotal,expectedQuantity,regraGeralAutonoma){
    if(!response||response.sucesso!==true||response.degradado!==false||response.rolloutAtivo!==true)return false;
    if(typeof response.revisao!=='string'||!response.revisao.trim())return false;
    var summary=response.resumo;
    if(!summary)return false;
    var fields=['subtotalIngressos','taxaCtPercentual','taxaCtTotal','taxaComprador','taxaProdutor','adicionaisComprador','totalComprador'];
    if(fields.some(function(field){
      return typeof summary[field]!=='number'||!isFinite(summary[field])||summary[field]<0;
    }))return false;
    function cents(value){return Math.round(value*100);}
    if(cents(summary.subtotalIngressos)!==cents(expectedSubtotal))return false;
    if(cents(summary.totalComprador)!==cents(summary.subtotalIngressos)+cents(summary.taxaComprador)+cents(summary.adicionaisComprador))return false;
    if(cents(summary.taxaCtTotal)!==cents(summary.taxaComprador)+cents(summary.taxaProdutor))return false;
    if(summary.taxaCtTipoCalculo==='FIXO_POR_INGRESSO'){
      var unit=summary.taxaCtFixaPorIngresso;
      var share=summary.compradorPercentualTaxa;
      if(!Number.isSafeInteger(expectedQuantity)||expectedQuantity<1||
         summary.quantidadeVendas!==expectedQuantity||summary.taxaCtPercentual!==0||
         typeof unit!=='number'||!isFinite(unit)||unit<0||
         Math.abs(unit*100-cents(unit))>0.000001||
         typeof share!=='number'||!isFinite(share)||share<0||share>100)return false;
      var fixedTotal=summary.subtotalIngressos>0?cents(unit)*expectedQuantity:0;
      if(!Number.isSafeInteger(fixedTotal)||cents(summary.taxaCtTotal)!==fixedTotal)return false;
      if(summary.pagadorTaxa==='COMPRADOR'&&share!==100)return false;
      if(summary.pagadorTaxa==='PRODUTOR'&&share!==0)return false;
      if(['COMPRADOR','PRODUTOR','DIVIDIDA'].indexOf(summary.pagadorTaxa)<0)return false;
      return cents(summary.taxaComprador)===Math.round(fixedTotal*share/100);
    }
    if(summary.taxaCtTipoCalculo!==undefined&&summary.taxaCtTipoCalculo!=='PERCENTUAL')return false;
    if(regraGeralAutonoma===true){
      var sharePct=summary.compradorPercentualTaxa;
      if(typeof sharePct!=='number'||!isFinite(sharePct)||sharePct<0||sharePct>100||
         summary.taxaCtPercentual>100||
         ['COMPRADOR','PRODUTOR','DIVIDIDA'].indexOf(summary.pagadorTaxa)<0||
         (summary.pagadorTaxa==='COMPRADOR'&&sharePct!==100)||
         (summary.pagadorTaxa==='PRODUTOR'&&sharePct!==0))return false;
      var pctTotal=Math.round(summary.subtotalIngressos*summary.taxaCtPercentual);
      return cents(summary.taxaCtTotal)===pctTotal&&cents(summary.taxaComprador)===Math.round(pctTotal*sharePct/100);
    }
    if(summary.pagadorTaxa!=='COMPRADOR'||summary.taxaProdutor!==0)return false;
    if(cents(summary.taxaComprador)!==Math.round(summary.subtotalIngressos*summary.taxaCtPercentual))return false;
    // Paid ERA sales must not silently use the zero-fee degraded fallback.
    if(summary.subtotalIngressos>0&&(summary.taxaComprador<=0||summary.taxaCtPercentual<=0))return false;
    return true;
  }

  var api={present:present,money:money,percent:percent,validQuote:validQuote};
  root.CTCheckoutCommercialPolicy=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);

