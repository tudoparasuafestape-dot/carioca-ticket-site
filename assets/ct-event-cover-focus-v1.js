(function(root){
  'use strict';
  function coordenada(v){return Number.isInteger(v)&&v>=0&&v<=100?v:50;}
  function aplicar(el,foco){
    if(!el?.style)return;
    el.style.setProperty('--ct-cover-x',coordenada(foco?.x)+'%');
    el.style.setProperty('--ct-cover-y',coordenada(foco?.y)+'%');
  }
  root.CTEventCoverFocus=Object.freeze({aplicar:aplicar});
})(window);
