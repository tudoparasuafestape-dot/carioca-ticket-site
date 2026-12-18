(function(root){
'use strict';
var base='https://cariocaticket.com.br';
var seen=new WeakSet();
function findCover(id,manifest,index,now){
 if(typeof id!=='string'||!/^EVT-[A-Za-z0-9_-]{2,215}$/.test(id)||!manifest||
    !Object.prototype.hasOwnProperty.call(manifest,id)||!Number.isFinite(now)||
    index?.schema!=='CT_PUBLISHED_SHARE_INDEX_V1'||!Array.isArray(index.entries))return '';
 var entries=index.entries.filter(function(row){return row?.eventId===id;});
 if(entries.length!==1)return '';
 var row=entries[0], end=Date.parse(row.endsAt), m=manifest[id];
 if(!Number.isFinite(end)||end<=now||row.detailUrl!==base+'/evento/?evento='+encodeURIComponent(id)||
    row.sharePath!=='/compartilhar/'+encodeURIComponent(id)+'/'||
    !/^\/assets\/ct-cover-[a-f0-9]{64}\.jpg$/.test(m?.mobile||''))return '';
 return base+m.mobile;
}
function show(container,id,allowed){
 if(!root.location||root.location.origin!==base||!container||seen.has(container)||
    typeof allowed!=='function'||!allowed())return;
 var doc=root.document,target=container.querySelector('[data-ct-loading-cover]');
 if(!target)return;
 seen.add(container);
 var controller=new root.AbortController();
 var timer=root.setTimeout(function(){controller.abort();},3000);
 var checks={cache:'no-store',credentials:'omit',redirect:'error',signal:controller.signal};
 function json(url){return root.fetch(url,checks).then(function(res){if(!res.ok)throw Error('CT_COVER_HTTP');return res.json();});}
 Promise.all([json('/assets/event-cover-public.json'),json('/assets/social-event-pages.json')])
 .then(function(data){
   var src=findCover(id,data[0],data[1],Date.now());
   if(!src||!allowed()||doc.hidden||!container.isConnected)return;
   var image=new root.Image();image.width=640;image.height=800;
   image.alt='Capa oficial do evento';image.className='ct-checkout-cover-preview-art';image.decoding='async';
   image.onload=function(){
      if(image.naturalWidth===640&&image.naturalHeight===800&&allowed()&&!doc.hidden&&container.isConnected){
        target.appendChild(image);target.hidden=false;
      }
   };
   image.src=src;
 }).catch(function(){}).finally(function(){root.clearTimeout(timer);});
}
root.CTCheckoutLoadingCover={show:show};
if(typeof module==='object'&&module.exports)module.exports={findCover:findCover};
}(typeof window==='object'?window:globalThis));
