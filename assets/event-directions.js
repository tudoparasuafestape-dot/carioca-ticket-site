/* Public event address only. No geolocation, geocoding, embeds or ride requests. */
(function () {
  'use strict';
  function text(source) {
    return window.CTEventI18n && typeof window.CTEventI18n.text === 'function' ? window.CTEventI18n.text(source) : source;
  }
  function setStatus(element, message) {
    element._directionsMessage = message;
    element.textContent = text(message);
  }
  function clean(value) {
    return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  }
  function usable(value) {
    var normalized = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    // Conservatively reject links and unresolved/remote-location descriptions.
    // This is an uncertainty filter, never a claim of physical-location verification.
    return value.length >= 3 && value.length <= 500 &&
      !/(?:[a-z][a-z0-9+.-]*:\/\/|https?:|www\.|@|<|>|\b[a-z0-9-]+\.[a-z]{2,63}\b)/i.test(value) &&
      !/\b(?:confirmar|definir|informar|nao informad[oa]|nao se aplica|em breve|pendente|aguarde|a ser confirmad[oa]|a ser definid[oa]|divulgad[oa]|enviad[oa]|online|on-line|on line|virtual|remot[oa]|zoom|google meet|teams|link|e-?mail)\b/.test(normalized) &&
      !/^(?:n\/a|[-–—.]+)$/.test(normalized);
  }
  // One canonical public address resolver for every provider and every render.
  // Presence/format checks are not a guarantee of a verified venue entrance.
  function venueKey(value){
    return clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  }
  function venueParts(venue,address){return [venueKey(venue)===venueKey(address)?'':clean(venue),clean(address)].filter(Boolean);}
  function venueLabel(venue,address){return venueParts(venue,address).join(' · ');}
  function resolve(event) {
    event = event || {};
    var venue = clean(event.local), address = clean(event.endereco);
    var city = clean(event.cidade), state = clean(event.uf);
    var ride=window.CTRideLocation, id=clean(event.id);
    var pin=ride&&ride.resolve(event,id,event.dropoff);
    var valid = usable(venue) && usable(address) && usable(city) &&
      /[A-Za-zÀ-ž]{2}/.test(address) &&
      (pin || /(?:\d|\bs\s*\/\s*n\b|\bsem n[uú]mero\b)/i.test(address)) &&
      /^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/i.test(state);
    if (!valid) return null;
    var destination = venueParts(venue,address).concat([city,state.toUpperCase(),'Brasil']).join(', ');
    try {
      if (pin) {
        var coordinates=encodeURIComponent(pin.latitude+','+pin.longitude);
        return {destination:destination,mapUrl:'https://www.google.com/maps/dir/?api=1&destination='+coordinates,
          wazeUrl:'https://waze.com/ul?ll='+coordinates+'&navigate=yes',uberUrl:ride.uberUrl(event,id,event.dropoff)};
      }
      var encoded = encodeURIComponent(destination);
      var mapUrl = 'https://www.google.com/maps/dir/?api=1&destination=' + encoded;
      if (mapUrl.length > 2048) return null;
      return { destination: destination, mapUrl: mapUrl,
        wazeUrl: 'https://waze.com/ul?q=' + encoded };
    } catch (_) { return null; }
  }
  function render(event) {
    var details = document.getElementById('directions-details');
    var unavailable = document.getElementById('directions-unavailable');
    var input = document.getElementById('directions-address');
    var map = document.getElementById('directions-map');
    var copy = document.getElementById('directions-copy');
    var status = document.getElementById('directions-status');
    var revision = {}; 
    if (!details || !unavailable || !input || !map || !copy || !status) return;
    var resolved = resolve(event);
    var valid = !!resolved;
    var destination = resolved ? resolved.destination : '';
    var mapUrl = resolved ? resolved.mapUrl : '';
    details.hidden = !valid;
    unavailable.hidden = valid;
    input.value = '';
    map.removeAttribute('href');
    setStatus(status, '');
    copy.onclick = null;
    copy.disabled = false;
    input._directionsRevision = revision;
    if (!valid) return;
    input.value = destination;
    map.href = mapUrl;
    copy.onclick = async function () {
      if (copy.disabled) return;
      copy.disabled = true;
      try {
        if (!navigator.clipboard || !window.isSecureContext) throw new Error('Clipboard unavailable');
        await navigator.clipboard.writeText(destination);
        if (input._directionsRevision === revision) setStatus(status, 'Endereço copiado. Cole no aplicativo de sua preferência.');
      } catch (_) {
        if (input._directionsRevision !== revision) return;
        input.focus();
        input.select();
        input.setSelectionRange(0, input.value.length);
        setStatus(status, 'Não foi possível copiar automaticamente. O endereço está selecionado; use a opção Copiar do seu dispositivo.');
      } finally {
        if (input._directionsRevision === revision) copy.disabled = false;
      }
    };
  }
  document.addEventListener('ct:public-language', function () {
    var status = document.getElementById('directions-status');
    if (status && status._directionsMessage) setStatus(status, status._directionsMessage);
  });
  window.CTEventDirections = Object.freeze({ render: render, resolve: resolve, venueLabel: venueLabel });
}());


/* Shared dropoff reader and generated location data; no additional request. */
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

/* Rivisao publicada do cadastro CT_EVENTO_DESEMBARQUE; nao editar a mao. */
window.CTVenueDropoffs=Object.freeze({"EVT-14022027-BLOCO-MALOKAS-ANO-5-6C9170AC":{"eventId":"EVT-14022027-BLOCO-MALOKAS-ANO-5-6C9170AC","addressKey":"[\"dom helder\",\"rua joao fragoso medeiros s n candeias\",\"jaboatao dos guararapes\",\"pe\"]","latitude":-8.1957915,"longitude":-34.9347228,"method":"confirmed","label":"Escola Zequinha Barreto","addressLine2":"Rua João Fragoso de Medeiros, s/n – Candeias, Jaboatão dos Guararapes – PE, Brasil"}});
