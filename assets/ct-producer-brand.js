(function(root){
  'use strict';
  const validId=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/.test(v);
  function imageUrl(v){
    if(typeof v!=='string'||v.length>614430||!/^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(v))return '';
    return v;
  }
  const brandLoads=new WeakMap();
  function renderEvent(el,p){
    if(!el)return;
    if(!p||!validId(p.id)){brandLoads.delete(el);render(el,null);return;}
    const prior=brandLoads.get(el);
    if(prior&&prior.id===p.id&&prior.nome===p.nome)return;
    const request={id:p.id,nome:p.nome};
    brandLoads.set(el,request);
    if(!render(el,request))return;
    const link=el.querySelector('a');
    if(!link)return;
    // Explicit opt-in: never load multi-hundred-KB producer images in the event buy path.
    const view=node('button','Mostrar capa e logo do produtor');
    view.type='button';el.append(view);
    view.addEventListener('click',()=>{
      view.disabled=true;
      call('ctProdutorMarcaPublicaPROD',[request.id]).then(r=>{
        if(brandLoads.get(el)!==request)return;
        if(!r||r.sucesso!==true||r.produtor?.id!==request.id){view.textContent='Imagens indisponíveis';return;}
        render(el,{...r.produtor,nome:request.nome});
      },()=>{if(brandLoads.get(el)===request){view.disabled=false;view.textContent='Tentar carregar a marca novamente';}});
    },{once:false});
  }
  function profileLink(id){return validId(id)?'/produtor-publico/?produtor='+encodeURIComponent(id):'';}
  function node(name,text){const e=document.createElement(name);if(text)e.textContent=text;return e;}
  function img(url,alt,kind){
    url=imageUrl(url);if(!url)return null;
    const e=node('img');e.alt=alt;e.className='ctb-'+kind;e.loading='lazy';e.decoding='async';
    e.referrerPolicy='no-referrer';e.addEventListener('error',()=>e.remove(),{once:true});e.src=url;return e;
  }
  function render(el,p,options){
    if(!el)return false;el.replaceChildren();el.hidden=true;
    if(!p||!validId(p.id)||typeof p.nome!=='string'||!p.nome.trim()||p.nome.length>250)return false;
    const opts=options||{};
    const media=[img(p.capaUrl,'Capa de '+p.nome,'capa'),img(p.logoUrl,'Logo de '+p.nome,'logo')];
    for(const e of media)if(e)el.append(e);
    if(!media[0]){
      const placeholder=node('div',p.nome);
      placeholder.className='ctb-default';
      placeholder.setAttribute('aria-hidden','true');
      el.prepend(placeholder);
    }
    if(opts.publicPage)el.append(node('h1',p.nome));
    else if(opts.preview){if(media.every(x=>!x))el.append(node('p','Sem imagem de marca cadastrada.'));}
    else{
      const a=node('a',p.nome);a.href=profileLink(p.id);a.className='ctb-link';el.append(a);
    }
    el.hidden=false;return true;
  }
  function call(action,args){
    return new Promise((ok,fail)=>root.google.script.run.withSuccessHandler(ok).withFailureHandler(fail)[action].apply(null,args));
  }
  function publicPage(){
    const wrap=document.getElementById('ctb-public');
    if(!wrap)return;
    const status=document.getElementById('ctb-public-status');
    const ids=new URLSearchParams(root.location.search).getAll('produtor');
    const missing=()=>{status.textContent='Perfil público indisponível.';};
    if(ids.length!==1||!validId(ids[0])){missing();return;}
    call('ctProdutorMarcaPublicaPROD',[ids[0]]).then(r=>{
      if(!r||r.sucesso!==true||r.produtor?.id!==ids[0]||!render(wrap,r.produtor,{publicPage:true})){missing();return;}
      status.hidden=true;document.title=r.produtor.nome+' · Carioca Ticket';
    },missing);
  }
  function editor(context){
    const open=document.getElementById('ctb-open'),d=document.getElementById('ctb-editor');
    if(!open||!d)return;
    const Q=s=>d.querySelector(s), form=Q('form'), status=Q('[role=status]'), actions=Q('fieldset'), type=Q('select'), file=Q('input'), prev=Q('.ctb-visual'), link=Q('a');
    let serial=0,s=null,rev=null;
    function same(ctx){
      const x=context();return x&&ctx&&x.id===ctx.id&&x.token===ctx.token;
    }
    function renderEdit(r,ctx){
      if(!r||r.sucesso!==true||r.produtor?.id!==ctx.id||typeof r.produtor.nome!=='string'||r.revisao==null)throw Error('CT_BRAND_DENIED');
      rev=r.revisao;Q('h3').textContent=r.produtor.nome;
      render(prev,{id:ctx.id,nome:r.produtor.nome,capaUrl:r.marca?.capaUrl,logoUrl:r.marca?.logoUrl},{preview:true});
      actions.disabled=false;
    }
    function dispose(){serial++;s=null;rev=null;actions.disabled=true;file.value='';prev.replaceChildren();link.hidden=true;Q('h3').textContent='';}
    async function request(acao,extra){
      const ctx=s, req=++serial;
      if(!same(ctx)||!d.open)return;
      actions.disabled=true;
      status.textContent=acao==='ler'?'Consultando cadastro…':'Salvando marca…';
      try{
        const r=await call('ctProdutorMarcaEditarPROD',[ctx.token,{acao,produtorId:ctx.id,...extra}]);
        if(req!==serial||!d.open||!same(ctx))return;
        renderEdit(r,ctx);status.textContent=acao==='ler'?'':acao==='apagar'?'Imagem removida.':'Imagem salva.';
        link.href=profileLink(ctx.id);link.hidden=false;
      }catch(_){
        if(req!==serial||!d.open||!same(ctx))return;
        status.textContent='Não foi possível confirmar. Feche e reabra para conferir o cadastro antes de tentar novamente.';
        actions.disabled=true;
      }
    }
    open.addEventListener('click',()=>{
      const x=context();if(!x||!validId(x.id)||!x.token)return;
      dispose();s=x;d.showModal();request('ler',{});
    });
    form.addEventListener('submit',async e=>{
      e.preventDefault();const f=file.files?.[0],ctx=s,req=serial;
      if(!f||!/^image\/(jpeg|png)$/.test(f.type)||!f.size||f.size>460800){
        status.textContent='Selecione uma imagem oficial JPEG ou PNG de até 450 KiB.';return;
      }
      if(!same(ctx)||rev==null)return;
      actions.disabled=true;
      status.textContent='Preparando imagem…';
      try{
        const buffer=await f.arrayBuffer(),bytes=new Uint8Array(buffer);
        let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode.apply(null,bytes.subarray(i,i+8192));
        if(req!==serial||!d.open||!same(ctx))return;
        await request('salvar',{tipo:type.value,revisao:rev,base64:btoa(str)});
        if(req+1===serial&&d.open&&same(ctx))file.value='';
      }catch(_){if(req===serial&&same(ctx)){status.textContent='Não foi possível ler a imagem.';actions.disabled=false;}}
    });
    Q('[data-ctb-remove]').addEventListener('click',()=>{
      if(rev==null||!same(s)||!root.confirm('Remover a imagem selecionada da página pública?'))return;
      request('apagar',{tipo:type.value,revisao:rev});
    });
    Q('[data-ctb-close]').addEventListener('click',()=>d.close());
    d.addEventListener('close',dispose);
    document.getElementById('producerSelect')?.addEventListener('change',()=>{if(d.open)d.close();});
    return {close:()=>{if(d.open)d.close();dispose();}};
  }
  root.CTProducerBrand=Object.freeze({render,renderEvent,editor,publicPage,imageUrl,profileLink});
})(window);
