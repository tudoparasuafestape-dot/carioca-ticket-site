(function(){
  'use strict';
  if(!('serviceWorker' in navigator))return;
  const isCheckout=/^\/checkout(?:-v2)?\/(?:index\.html)?$/.test(location.pathname);
  window.addEventListener('load',function(){
    navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).then(function(reg){
      if(isCheckout)return reg.update();
    }).catch(function(){
      // Native checkout still works when browser policy disables the worker.
    });
  },{once:true});
}());
