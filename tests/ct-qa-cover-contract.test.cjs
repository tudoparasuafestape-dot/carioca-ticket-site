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
test('hash diferente ou ausente falha, sem nova requisição',async()=>{
 const loc={evaluate:async()=> 'https://cariocaticket.com.br/capa-bsw-folia.jpg'};
 const h=crypto.createHash('sha256').update('ficticio').digest('hex');
 const fake={coverReceipts:[{url:'https://cariocaticket.com.br/capa-bsw-folia.jpg',path:'/capa-bsw-folia.jpg',sha256:h,http:200,bytes:8,contentType:'image/jpeg'}]};
 await assert.rejects(()=>verifyOfficialCover(fake,loc,spec,approvedImageUrl('/capa-bsw-folia.jpg',spec)),/diverge/);
 await assert.rejects(()=>verifyOfficialCover({coverReceipts:[]},loc,spec,approvedImageUrl('/capa-bsw-folia.jpg',spec)),/Sem bytes recebidos/);
 const synthetic={paths:{'/capa-bsw-folia.jpg':h}};
 await verifyOfficialCover(fake,loc,synthetic,approvedImageUrl('/capa-bsw-folia.jpg',synthetic));
});
