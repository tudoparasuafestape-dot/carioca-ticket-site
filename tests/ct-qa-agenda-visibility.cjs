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
// A hidden event rail has a logical selection. Scrolling a descendant into
// view can change scrollLeft without selecting the card. Do not do that.
const MAX_NAVIGATIONS=4;
async function railState(locator,budget){
 return locator.evaluate(el=>{
  const rail=el.closest('#events-grid.is-event-rail');
  if(!rail)return null;
  const card=el.closest('article[data-event-id]'),cards=[...rail.querySelectorAll('article[data-event-id]')];
  const rr=rail.getBoundingClientRect(),r=el.getBoundingClientRect();
  const x0=Math.max(0,rr.left),x1=Math.min(innerWidth,rr.right),y0=Math.max(0,rr.top,r.top),y1=Math.min(innerHeight,rr.bottom,r.bottom);
  const visible=[];
  for(const c of cards){
   const im=c.querySelector('.catalog-photo img');if(!im)continue;
   const b=im.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2;
   const hit=x>=0&&x<innerWidth&&y>=0&&y<innerHeight?document.elementFromPoint(x,y):null;
   if(hit&&hit.closest('article[data-event-id]')===c)visible.push(cards.indexOf(c));
  }
  const points=[];
  if(x1-x0>160&&y1-y0>60){
   const y=(y0+y1)/2;
   for(const f of [.74,.26,.6,.4]){
    const x=x0+(x1-x0)*f,hit=document.elementFromPoint(x,y);
    // A swipe starts only on the rail/cover, never on a link, a buy
    // control or an overlay. No click on a card is performed.
    if(hit&&rail.contains(hit)&&!hit.closest('a,button,input,select,textarea,[role="button"],[role="link"]'))points.push({x,y});
   }
  }
  return {index:cards.indexOf(card),count:cards.length,visible,scrollLeft:Math.round(rail.scrollLeft),
   centerX:r.left+r.width/2,viewportW:innerWidth,railLeft:x0,railRight:x1,points,
   selected:card?.getAttribute('aria-current')||card?.getAttribute('aria-selected')||null};
 },undefined,{timeout:budget.remaining('estado carrossel')});
}
async function verticalPage(locator,budget){
 // Only the document is scrolled vertically; never the hidden rail or any
 // descendant ancestor's scrollLeft. This does not change logical selection.
 await locator.evaluate(el=>{
  const r=el.getBoundingClientRect();
  if(r.top<8||r.bottom>innerHeight-8)window.scrollBy({top:r.top+r.height/2-innerHeight/2,left:0,behavior:'instant'});
 },undefined,{timeout:budget.remaining('rolagem vertical página')});
}
async function navigateRail(img,rail,budget,progress){
 const page=img.page(),direction=rail.visible.length===1&&rail.visible[0]!==rail.index
  ?(rail.index>rail.visible[0]?'next':'previous'):(rail.centerX>=rail.viewportW/2?'next':'previous');
 // Explicit semantic carousel controls only, not any event / purchase link.
 const names=direction==='next'?['Próximo evento','Próximo','Seguinte','Next event','Next']:['Evento anterior','Anterior','Previous event','Previous'];
 for(const name of names){
  const control=page.getByRole('button',{name,exact:true}).and(page.locator('button[aria-controls="events-grid"]'));
  if(await control.count()!==1||!await control.isVisible())continue;
  if(!await control.evaluate(b=>!b.closest('article[data-event-id],form')&&!b.form,undefined,{timeout:budget.remaining('controle carrossel')}))continue;
  await control.click({trial:true,timeout:Math.min(350,budget.remaining('trial controle'))}).catch(()=>{});
  const hit=await inspect(control,false,budget.remaining('hit controle'));
  if(!hit.hitInsidePhoto)continue;
  await control.click({timeout:Math.min(500,budget.remaining('seleção carrossel'))});
  progress.navigation.push({method:'control',direction,name,ms:budget.elapsed(),before:rail.scrollLeft,visible:rail.visible});
  return true;
 }
 const points=rail.points.filter(p=>direction==='next'?p.x-rail.railLeft>140:rail.railRight-p.x>140);
 if(!points.length)return false;
 const start=points[0],end=direction==='next'?Math.max(rail.railLeft+10,start.x-200):Math.min(rail.railRight-10,start.x+200);
 if(Math.abs(end-start.x)<120)return false;
 // Real mobile input via Chromium's touch protocol, never a DOM event or
 // scrollLeft mutation. Always release the touch even on timeout.
 const cdp=await page.context().newCDPSession(page);
 let started=false;
 try{
  budget.remaining('início swipe');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:start.x,y:start.y}]});started=true;
  for(let i=1;i<=8;i++){
   budget.remaining('swipe carrossel');
   await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:start.x+(end-start.x)*i/8,y:start.y}]});
   await new Promise(r=>setTimeout(r,18));
  }
 }finally{
  if(started)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}).catch(()=>{});
  await cdp.detach().catch(()=>{});
 }
 progress.navigation.push({method:'touch-swipe',direction,ms:budget.elapsed(),before:rail.scrollLeft,visible:rail.visible});
 return true;
}
async function bringRailCoverIntoView(img,budget,progress,label){
 let next=0,last=null,stable=0;
 progress.navigation=[];progress.scrollAttempts=[];progress.stage='navegação real carrossel';
 try{
  await verticalPage(img,budget);
  for(;;){
   budget.remaining('capa carrossel '+label);
   last=await inspect(img,true,budget.remaining('capa carrossel'));
   const rail=await railState(img,budget);progress.last=last;progress.rail=rail;
   if(last.ready&&rail.visible.includes(rail.index)){
    // Multiple consecutive observations allow transitions to settle.
    if(++stable>=2)return last;
   }else{
    stable=0;
    if(progress.navigation.length<MAX_NAVIGATIONS&&performance.now()>=next){
     await verticalPage(img,budget);
     if(await navigateRail(img,rail,budget,progress))next=performance.now()+350;
     else next=performance.now()+100;
    }
   }
   await new Promise(r=>setTimeout(r,Math.min(45,budget.remaining('estabilizar seleção'))));
  }
 }catch(e){progress.failure={message:String(e.message).slice(0,200),hitTarget:last?.hitTarget??null};throw e;}
}

async function reposition(locator,align,budget,label){
 await locator.evaluate((el,a)=>el.scrollIntoView({block:a,inline:a==='center'?'center':'nearest',behavior:'instant'}),align,{timeout:budget.remaining('rolagem '+label)});
}
async function bringCoverIntoView(img,budget,progress,label){
 progress.stage='localizar imagem';
 // A lazy/partly offscreen card may be attached before its image is visible.
 await img.waitFor({state:'attached',timeout:budget.remaining('imagem '+label)});
 if(await railState(img,budget))return bringRailCoverIntoView(img,budget,progress,label);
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
  const rail=await railState(button,budget);
  if(rail)await verticalPage(button,budget);
  else await reposition(button,'center',budget,'botão '+label);
  progress.buttonBeforeTrial=await inspect(button,false,budget.remaining('inspecionar botão '+label));
  // For the hidden rail, require actual hit BEFORE trial (which can otherwise
  // scroll horizontally). No trial on an inactive/obscured link.
  if(rail)assert.ok(progress.buttonBeforeTrial.hitInsidePhoto&&progress.buttonBeforeTrial.intersection>=90,'Link inativo ou interceptado no carrossel');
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
module.exports={inspect,bringCoverIntoView,trialAgendaButton,MAX_SCROLLS,MAX_NAVIGATIONS};
