const {test}=require('node:test'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const M=require('../assets/event-cover-public.json'),social=require('../assets/social-event-pages.json');
const api=require('../assets/event-cover-contract.js');
const idx=require('../assets/public-share-index.js');
const [mal,bsw]=Object.keys(M),base='https://cariocaticket.com.br';
test('a capa aprovada pertence ao ID exato; editorial e conta privada não recebem fallback público',()=>{
 assert.deepEqual(api.urls(bsw,{id:mal},{},{publicationMatch:true}),[]);
 assert.equal(api.approved(mal,{id:mal,modoAcesso:'NAO_LISTADO'},{},{publicationMatch:true}),null);
 assert.equal(api.approved(mal,{id:mal},{},{editorial:true,publicationMatch:true}),null);
 assert.equal(api.approved(mal,{id:mal},{},{publicationMatch:false}),null);
 assert.equal(api.urls(mal,{id:mal},{},{publicationMatch:true})[0],base+M[mal].mobile);
});
test('substituição cadastrada preservada e poster testado no mesmo evento',()=>{
 const visual={capaUrl:'/assets/revisao-nova.jpg',posterUrl:'/assets/poster-desde-cadastro.jpg'};
 assert.deepEqual(api.urls(mal,{id:mal},visual,{publicationMatch:true}),[base+visual.capaUrl,base+visual.posterUrl]);
});
test('arte publicada e prévia social inteira validadas com hash e expiração',()=>{
 for(const id of [mal,bsw]){
  const row=M[id], img=fs.readFileSync(path.join(__dirname,'..',row.mobile));
  assert.equal(img.length,row.bytes);assert(img.length<150000);
  assert(row.mobile.includes(createHash('sha256').update(img).digest('hex')));
  const entry=social.entries.find(x=>x.eventId===id);assert(entry);
  const p=fs.readFileSync(path.join(__dirname,'..',entry.sharePath,'index.html'),'utf8');
  assert(p.includes('property="og:image" content="'+base+row.mobile+'"'));
  assert(p.includes('width="640" height="800"'));
  assert.equal(idx.select(social,id,Date.parse(entry.endsAt)-1),base+entry.sharePath);
  assert.equal(idx.select(social,id,Date.parse(entry.endsAt)),base+'/');
 }
});
