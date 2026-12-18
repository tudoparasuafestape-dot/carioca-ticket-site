const {test}=require('node:test'),assert=require('node:assert/strict');
const {findCover}=require('../assets/checkout-latency.js');
const id='EVT-TEST-PUBLICO';const base='https://cariocaticket.com.br';
const valid='/assets/ct-cover-'+'a'.repeat(64)+'.jpg';
const m={[id]:{mobile:valid}};
const row={eventId:id,detailUrl:base+'/evento/?evento='+id,sharePath:'/compartilhar/'+id+'/',endsAt:'2027-01-17T21:00:00.000Z'};
const index={schema:'CT_PUBLISHED_SHARE_INDEX_V1',entries:[row]};
const now=Date.parse('2027-01-17T20:00:00.000Z');
test('only the currently published matching cover is used',()=>assert.equal(findCover(id,m,index,now),base+valid));
test('ending, missing, unrelated, and duplicate event IDs never show artwork',()=>{
 assert.equal(findCover(id,m,index,Date.parse(row.endsAt)),'');
 assert.equal(findCover(id,{},index,now),'');
 assert.equal(findCover('EVT-OUTRO',m,index,now),'');
 assert.equal(findCover(id,m,{...index,entries:[row,row]},now),'');
});
test('mismatched detail/share paths and external covers are rejected',()=>{
 assert.equal(findCover(id,{[id]:{mobile:'https://example.com/x.jpg'}},index,now),'');
 assert.equal(findCover(id,m,{...index,entries:[{...row,detailUrl:row.detailUrl+'&token=secret'}]},now),'');
 assert.equal(findCover(id,m,{...index,entries:[{...row,sharePath:'/compartilhar/EVT-OTHER/'}]},now),'');
});
