'use strict';
const assert=require('node:assert/strict');
const MAX_SCROLLS=3;
const alignments=['center','end','start'];
// Read metadata only, never text/values or customer data. All evaluations use
// locators, not waitForFunction/unsafe-eval. No page CSS/DOM mutations.
async function inspect(locator,cover=true,timeout=500){
 return locator.evaluate((el,isCover)=>{
  const r=el.getBoundingClientRect(),parent=el.parentElement?.getBoundingClientRect()||r,s=getComputedStyle(el);
  const viewport={w:innerWidth,h:innerHeight,scrollX,scrollY};
  const clip={left:0,top:0,right:innerWidth,bottom:innerHeight};
  const ancestors=[];
  const safe=v=>typeof v==='string'?v.replace(/[^a-zA-Z0-9_:\-]/g,'').slice(0,72):'';
  const rect=a=>({x:Math.round(a.x),y:Math.round(a.y),w:Math.round(a.width),h:Math.round(a.height)});
  const describe=node=>{
   if(!node)return null;
   const st=getComputedStyle(node),box=node.getBoundingClientRect();
   return {tag:node.tagName,id:safe(node.id),classes:[...node.classList].slice(0,5).map(safe),
    role:safe(node.getAttribute('role')),position:st.position,pointerEvents:st.pointerEvents,
    zIndex:st.zIndex,rect:rect(box)};
  };
  for(let a=el.parentElement;a&&a!==document.documentElement;a=a.parentElement){
   const st=getComputedStyle(a),box=a.getBoundingClientRect(),ox=st.overflowX,oy=st.overflowY;
   if(/^(auto|scroll|hidden|clip)$/.test(ox)){clip.left=Math.max(clip.left,box.left);clip.right=Math.min(clip.right,box.right);}
   if(/^(auto|scroll|hidden|clip)$/.test(oy)){clip.top=Math.max(clip.top,box.top);clip.bottom=Math.min(clip.bottom,box.bottom);}
   if(/^(auto|scroll|hidden|clip)$/.test(ox)||/^(auto|scroll|hidden|clip)$/.test(oy)){
    if(ancestors.length<5)ancestors.push({...describe(a),overflowX:ox,overflowY:oy,scrollLeft:Math.round(a.scrollLeft),scrollTop:Math.round(a.scrollTop)});
   }
  }
  const vw=Math.max(0,Math.min(r.right,clip.right)-Math.max(r.left,clip.left));
  const vh=Math.max(0,Math.min(r.bottom,clip.bottom)-Math.max(r.top,clip.top));
  const intersection=Math.min(1,(vw*vh)/Math.max(1,r.width*r.height));
  const cx=r.left+r.width/2,cy=r.top+r.height/2;
  const inViewport=cx>=0&&cx<innerWidth&&cy>=0&&cy<innerHeight;
  const stack=inViewport?document.elementsFromPoint(cx,cy).slice(0,5):[];
  const top=stack[0]||null,photo=el.closest('.catalog-photo');
  // Image wrapper containing the image is acceptable; unrelated siblings,
  // fixed/sticky overlays and modal elements are not.
  const hit=Boolean(top&&(isCover?(top===el||(photo&&photo.contains(top)&&top.contains(el))):(top===el||el.contains(top))));
  const visible=r.width>0&&r.height>0&&s.display!=='none'&&s.visibility==='visible'&&Number(s.opacity)>0;
  const decoded=!isCover||Boolean(el.complete&&el.naturalWidth>0);
  return {w:parent.width,h:parent.height,iw:r.width,ih:r.height,nw:el.naturalWidth||0,nh:el.naturalHeight||0,fit:s.objectFit,
   complete:isCover?el.complete:true,decoded,visible,intersection:Math.round(intersection*100),hitInsidePhoto:hit,
   ready:decoded&&visible&&intersection>=.9&&hit,viewport,rect:rect(r),scrollContainers:ancestors,
   hitPoint:{x:Math.round(cx),y:Math.round(cy),inViewport},hitTarget:describe(top),hitStack:stack.map(describe)};
 },cover,{timeout});
}
async function reposition(locator,align,budget,label){
 await locator.evaluate((el,a)=>el.scrollIntoView({block:a,inline:a==='center'?'center':'nearest',behavior:'instant'}),align,{timeout:budget.remaining('rolagem '+label)});
}
async function bringCoverIntoView(img,budget,progress,label){
 progress.stage='localizar imagem';
 // A lazy/partly offscreen card may be attached before its image is visible.
 await img.waitFor({state:'attached',timeout:budget.remaining('imagem '+label)});
 progress.stage='centralizar e medir capa';
 let attempts=0,last=null,nextScrollAt=0;
 progress.scrollAttempts=[];
 try{
  for(;;){
   budget.remaining('capa visível '+label);
   if(attempts<MAX_SCROLLS&&performance.now()>=nextScrollAt&&(!last||!last.hitInsidePhoto||last.intersection<90)){
    const align=alignments[attempts++];
    await reposition(img,align,budget,label);
    progress.scrollAttempts.push({align,ms:budget.elapsed()});
    nextScrollAt=performance.now()+150;
   }
   last=await inspect(img,true,budget.remaining('inspecionar capa '+label));
   progress.last=last;
   if(last.ready)return last;
   await new Promise(r=>setTimeout(r,Math.min(40,budget.remaining('capa visível '+label))));
  }
 }catch(e){
  // Preserve the actual last observation and report the target, not a guessed
  // advertiser/overlay. The deadline is never reset after repositioning.
  progress.failure={message:String(e.message).slice(0,200),hitTarget:last?.hitTarget??null};
  throw e;
 }
}
async function trialAgendaButton(button,budget,progress,label){
 progress.stage='trial de toque no link';
 try{
  // Center the actual link before Playwright's no-click actionability check.
  // No force:true, overlay hiding, close-button click or JS click.
  await reposition(button,'center',budget,'botão '+label);
  progress.buttonBeforeTrial=await inspect(button,false,budget.remaining('inspecionar botão '+label));
  await button.click({trial:true,timeout:budget.remaining('botão acionável '+label)});
  const ms=budget.elapsed();
  budget.remaining('fim trial '+label);
  progress.buttonAfterTrial=await inspect(button,false,budget.remaining('hit-test botão '+label));
  assert.ok(progress.buttonAfterTrial.hitInsidePhoto,'Link deixou de receber o toque após trial');
  return ms;
 }catch(e){
  // Diagnostic-only read after a failed trial; never yields a pass or restarts clock.
  progress.buttonFailure=await inspect(button,false,500).catch(()=>null);
  throw e;
 }
}
module.exports={inspect,bringCoverIntoView,trialAgendaButton,MAX_SCROLLS};
