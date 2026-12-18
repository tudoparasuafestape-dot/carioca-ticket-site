(function(root){
  'use strict';
  var origin='https://cariocaticket.com.br';
  var published={
  "EVT-14022027-BLOCO-MALOKAS-ANO-5-6C9170AC": {
    "source": "/assets/event-covers/1002495545_15_40r2.jpg",
    "sourceSha256": "a24e5eda4ad12fb7dca8a0ef70757b3923afaa04fbc452b64389647e1a44a685",
    "mobile": "/assets/ct-cover-83b869a423a09856d2eb880f77de7142a66bfcad98c8c0a83c4e28e2ce418f8c.jpg",
    "bytes": 127148
  },
  "EVT-17012027-BSW-FOLIA-BAF8C779": {
    "source": "/assets/event-covers/sha256-67242631695f60852a34d249e6198ab3b98b5790a39789c40b02f0fb5cdffee5.png",
    "sourceSha256": "67242631695f60852a34d249e6198ab3b98b5790a39789c40b02f0fb5cdffee5",
    "mobile": "/assets/ct-cover-c4a01050bede01e6cc99501336cc87ad7ee144ca9b3b352db33b88ec4137e5c6.jpg",
    "bytes": 135125
  }
};
  var tasks=new WeakMap();
  function safe(value){
    if(typeof value!=='string'||!value.trim())return '';
    try{var u=new URL(value,origin);
      return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';
    }catch(_){return '';}
  }
  function approved(id,event,visual,options){
    if(!event||event.id!==id||!options||options.editorial||event.editorial||
       (event.modoAcesso&&event.modoAcesso!=='PUBLICO')||
       !Object.prototype.hasOwnProperty.call(published,id))return null;
    var row=published[id], raw=visual||{};
    var current=safe(raw.capaUrl)||safe(raw.posterUrl)||safe(event.capaUrl);
    // A publish-time derivative must never override a newer configured cover.
    return current===safe(row.source)||(!current&&options.publicationMatch===true)?row:null;
  }
  function urls(id,event,visual,options){
    if(!event||event.id!==id)return [];
    var v=visual||{},row=approved(id,event,v,options);
    return Array.from(new Set([row&&row.mobile,v.capaUrl,v.posterUrl,event.capaUrl,row&&row.source].map(safe).filter(Boolean)));
  }
  function paint(image, urls, ready, missing){
    var key=urls.join('\u001f'),current=tasks.get(image);
    if(current&&current.key===key&&(current.pending||current.ready&&image.getAttribute('src')===current.ready))return;
    var task={key:key,pending:true,ready:null};
    tasks.set(image,task);
    image.onload=image.onerror=null;
    // Keep an already decoded cover only if it still belongs to this candidate set.
    if(!current||!current.ready||!urls.includes(current.ready)){image.removeAttribute('src');missing();}
    var cursor=0;
    function next(){
      if(tasks.get(image)!==task)return;
      if(cursor===urls.length){task.pending=false;tasks.delete(image);image.removeAttribute('src');missing();return;}
      var source=urls[cursor++],preload=new root.Image();
      preload.decoding='async';preload.fetchPriority='high';
      preload.onload=function(){
        if(!preload.naturalWidth){next();return;}
        // onload fires after the complete body, not a partially decoded scan.
        if(tasks.get(image)!==task)return;
        task.ready=source;task.pending=false;
        image.src=source;ready();
      };
      preload.onerror=next;
      preload.src=source;
    }
    next();
  }
  root.CTPublicEventCover={urls:urls,approved:approved,paint:paint};
  if(typeof module==='object'&&module.exports)module.exports=root.CTPublicEventCover;
}(typeof window==='object'?window:globalThis));
