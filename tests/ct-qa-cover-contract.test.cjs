'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {coverSpec,approvedImageUrl,verifyOfficialCover}=require('./ct-qa-cover-contract.cjs');
const hash='a'.repeat(64),sourceHash='b'.repeat(64);
const m={'EVT-17012027-BSW-FOLIA-BAF8C779':{mobile:'/assets/ct-cover-'+hash+'.jpg',source:'/assets/original-bsw.png',sourceSha256:sourceHash}};
const spec=coverSpec('BSW-ABADA',m);
test('identidade capa via manifesto, não id legado',()=>{
 assert.equal(approvedImageUrl('/capa-bsw-folia.jpg',spec).sha,hash);
 assert.equal(approvedImageUrl('/assets/original-bsw.png',spec).sha,sourceHash);
 assert.equal(approvedImageUrl('/capa-malokas.jpg',spec),null);
 assert.equal(approvedImageUrl('/assets/ct-logo.jpg',spec),null);
 assert.equal(approvedImageUrl('https://evil.example/capa-bsw-folia.jpg',spec),null);
 assert.equal(approvedImageUrl('/capa-bsw-folia.jpg?token=123',spec),null);
});
test('hash diferente falha e não segue redirect, sem rede',async()=>{
 const loc={evaluate:async()=> 'https://cariocaticket.com.br/capa-bsw-folia.jpg'};
 const fake={request:{get:async(u,o)=>{assert.equal(o.maxRedirects,0);return {status:()=>200,headers:()=>({'content-type':'image/jpeg'}),body:async()=>Buffer.from('ficticio')};}}};
 await assert.rejects(()=>verifyOfficialCover(fake,loc,spec,approvedImageUrl('/capa-bsw-folia.jpg',spec)),/não corresponde/);
 const h=crypto.createHash('sha256').update('ficticio').digest('hex');
 const synthetic={paths:{'/capa-bsw-folia.jpg':h}};
 await verifyOfficialCover(fake,loc,synthetic,approvedImageUrl('/capa-bsw-folia.jpg',synthetic));
});
