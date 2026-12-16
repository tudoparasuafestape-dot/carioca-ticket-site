/* CT build ct-checkout-espera-v1-20261216: revalidate only public checkout document navigation.
   Never intercept Apps Script, POST, payment, links outside checkout or storage. */
const checkoutRelease='ct-checkout-espera-v1-20261216';
self.addEventListener('install',()=>{self.skipWaiting();});
self.addEventListener('activate',event=>{event.waitUntil(self.clients.claim());});
self.addEventListener('fetch',event=>{
  const r=event.request;
  if(r.mode!=='navigate'||r.method!=='GET')return;
  const url=new URL(r.url);
  if(url.origin!==self.location.origin||!['/checkout/','/checkout/index.html','/checkout-v2/','/checkout-v2/index.html'].includes(url.pathname))return;
  url.searchParams.set('ct_checkout_rev',checkoutRelease);
  // No CacheStorage reads, writes or eviction; identity storage is untouched.
  event.respondWith(fetch(url.href,{method:'GET',credentials:'same-origin',redirect:'follow',cache:'reload'}));
});
