'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const {ORIGIN,readAsset}=require('./ct-qa-readonly-guard.cjs');
function coverSpec(lot,manifest){
 const ids={
  'BSW-ABADA':['EVT-17012027-BSW-FOLIA-BAF8C779','/capa-bsw-folia.jpg'],
  'MAL-CAMISA':['EVT-14022027-BLOCO-MALOKAS-ANO-5-6C9170AC','/capa-malokas.jpg']
 };
 const row=ids[lot];assert.ok(row,'Lote não homologado');
 const entry=manifest[row[0]];assert.ok(entry,'Manifesto sem evento '+row[0]);
 const hash=entry.mobile.match(/^\/assets\/ct-cover-([a-f0-9]{64})\.jpg$/)?.[1];
 assert.ok(hash,'Manifesto sem identidade da capa 4:5');
 assert.match(entry.sourceSha256,/^[a-f0-9]{64}$/);
 return {id:row[0],paths:{[row[1]]:hash,[entry.mobile]:hash,[entry.source]:entry.sourceSha256}};
}
function approvedImageUrl(raw,spec){
 try {
  const u=new URL(raw,ORIGIN);
  if(u.origin!==ORIGIN||u.username||u.password||!Object.hasOwn(spec.paths,u.pathname))return null;
  if([...u.searchParams].some(([k,v])=>k!=='v'||!/^[a-zA-Z0-9._-]+$/.test(v)))return null;
  return {url:u.href,path:u.pathname,sha:spec.paths[u.pathname]};
 } catch{return null;}
}
async function inspectImages(page,spec){
 const inventory=await page.locator('img').evaluateAll(images=>images.map((el,index)=>{
  const r=el.getBoundingClientRect(),s=getComputedStyle(el);
  return {index,src:el.currentSrc||el.src,complete:el.complete,nw:el.naturalWidth,nh:el.naturalHeight,w:r.width,h:r.height,
   visible:r.width>0&&r.height>0&&s.display!=='none'&&s.visibility==='visible'&&Number(s.opacity)>0,
   id:el.id||null};
 }));
 return inventory.map(({src,...item})=>({...item,approved:approvedImageUrl(src,spec)}));
}
async function selectOfficialCover(page,spec,clock){
 // Do not depend on an old id. Accept only a visible, decoded, correct-event image
 // from the versioned manifest; never choose the first arbitrary image.
 let state=[];
 try{
  while(true){
   clock.remaining('localizar capa oficial');
   state=await inspectImages(page,spec);
   const matches=state.filter(x=>x.approved&&x.visible&&x.complete&&x.nw>0&&x.nh>0);
   if(matches.length===1){
    const hit=matches[0];
    assert.ok(Math.abs(hit.nw/hit.nh-.8)<.012,'Arte oficial não é 4:5');
    assert.ok(Math.abs(hit.w/hit.h-.8)<.025,'Capa exibida não é 4:5');
    return {locator:page.locator('img').nth(hit.index),image:hit.approved};
   }
   assert.ok(matches.length<=1,'Mais de uma capa oficial visível; prova ambígua');
   await new Promise(r=>setTimeout(r,Math.min(50,clock.remaining('capa oficial visível'))));
  }
 }catch(e){
  throw new Error('Capa oficial não validada: '+e.message+'; inventário='+JSON.stringify(state.map(x=>({id:x.id,approved:x.approved?.path??null,visible:x.visible,loaded:x.complete&&x.nw>0,nw:x.nw,nh:x.nh,w:x.w,h:x.h}))));
 }
}
async function verifyOfficialCover(ctx,locator,spec,expected){
 const src=await locator.evaluate(el=>el.currentSrc||el.src);
 const selected=approvedImageUrl(src,spec);
 assert.equal(selected?.url,expected.url,'A capa mudou durante a medição');
 const response=await readAsset(ctx,selected.url,'checkout');
 assert.match(response.headers()['content-type']||'',/^image\/(?:jpeg|png|webp)(?:;|$)/i);
 assert.equal(crypto.createHash('sha256').update(await response.body()).digest('hex'),selected.sha,'Imagem não corresponde à capa cadastrada');
 return selected.path;
}
module.exports={coverSpec,approvedImageUrl,inspectImages,selectOfficialCover,verifyOfficialCover};
