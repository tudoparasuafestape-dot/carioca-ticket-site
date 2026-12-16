(function(root){
  'use strict';
  var event='EVT-14022027-BLOCO-MALOKAS-ANO-5-6C9170AC';
  var path='/assets/event-covers/1002495545_15_40r2.jpg';
  function pinned(id) { return id===event ? path : ''; }
  function read(id) {
    return new Promise(function(resolve,reject){
      root.google.script.run.withSuccessHandler(resolve).withFailureHandler(reject).ctEventoCapaInlineV2(id,false);
    });
  }
  root.CTEventCoverPublic={pinned:pinned,read:read};
})(window);
