/* Shared contract for a venue's saved, verified dropoff. No network or booking. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.CTRideLocation=factory();
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  var keys=['local','endereco','cidade','uf'];
  function clean(v){return typeof v==='string'?v.replace(/\s+/g,' ').trim():'';}
  function norm(v){return clean(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
  function signature(event){return event&&keys.every(function(k){return !!clean(event[k]);})?
    JSON.stringify(keys.map(function(k){return norm(event[k]);})):'';}
  function pointOf(p){return p&&typeof p.latitude==='number'&&Number.isFinite(p.latitude)&&Math.abs(p.latitude)<=90&&
    typeof p.longitude==='number'&&Number.isFinite(p.longitude)&&Math.abs(p.longitude)<=180&&
    (p.latitude!==0||p.longitude!==0);}
  function record(event,p,method){
    var key=signature(event), id=clean(event&&event.id);
    if(!key||!id||!pointOf(p))return null;
    return {eventId:id,addressKey:key,latitude:p.latitude,longitude:p.longitude,method:method};
  }
  // Strict provider contract: only an unambiguous precise civic address or matching venue.
  // No street/city centroid, interpolated address, partial match, or landmark substitution.
  function autoCandidate(event,candidates){
    if(!signature(event)||!Array.isArray(candidates)||candidates.length!==1)return null;
    var p=candidates[0];
    if(!pointOf(p)||p.precise!==true||p.partial!==false||norm(p.country)!=='br'||
       norm(p.city)!==norm(event.cidade)||norm(p.state)!==norm(event.uf))return null;
    var avenue=norm(event.endereco).split(/(?:^| )(?:s n|sem numero|[0-9]+)(?: |$)/)[0].trim();
    var venue=norm(p.venue)===norm(event.local)&&p.quality==='venue'&&norm(p.street)===avenue;
    var civic=p.quality==='entrance'&&norm(p.streetAndNumber)===norm(event.endereco)&&
       !/(?:^| )s n(?: |$)|sem numero/.test(norm(event.endereco));
    if(!venue&&!civic)return null;
    return record(event,p,'geocoded');
  }
  // This entry point is called by an authenticated venue owner/administrator
  // after verification. Never accept the user's claimed method in a public request.
  function confirmed(event,p){return record(event,p,'confirmed');}
  function resolve(event,expectedId,saved){
    var id=clean(expectedId), key=signature(event);
    if(!id||!key||id!==clean(event&&event.id)||!saved||saved.eventId!==id||saved.addressKey!==key||
       ['geocoded','confirmed'].indexOf(saved.method)<0||!pointOf(saved))return null;
    return {latitude:saved.latitude,longitude:saved.longitude,addressLine1:clean(saved.label).slice(0,180)||clean(event.local),
      addressLine2:clean(saved.addressLine2).slice(0,420)||[clean(event.endereco),clean(event.cidade),clean(event.uf),'Brasil'].join(', ')};
  }
  function uberUrl(event,id,saved){
    var p=resolve(event,id,saved);
    return p?'https://m.uber.com/looking?drop%5B0%5D='+encodeURIComponent(JSON.stringify(p)):'';
  }
  function registeredUrl(event,id,rows){
    var saved=event&&event.dropoff;
    if(!saved&&rows&&Object.prototype.hasOwnProperty.call(rows,id))saved=rows[id];
    return uberUrl(event,id,saved);
  }
  return Object.freeze({registeredUrl:registeredUrl,signature:signature,autoCandidate:autoCandidate,confirmed:confirmed,resolve:resolve,uberUrl:uberUrl});
});
