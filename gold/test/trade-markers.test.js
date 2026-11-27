import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tradeMarkers} from '../../public/treasury-trade-markers.js';
import {saveTradeReview} from '../lab/trade-review.mjs';
import {createArena} from '../lab/arena.mjs';

const id='12345678-1234-4234-8234-123456789abc';
const trade={side:-1,openedAt:1700000000000,closedAt:1700000060000,entry:3500,exit:3501};

test('chart markers represent execution side and both ends of a recorded short',()=>{
 const markers=tradeMarkers({id,rows:[{id:'TR-01',title:'Trend',recent:[trade]}]},'arena');
 assert.deepEqual(markers.map(({stage,side,price})=>[stage,side,price]),[
  ['entry','sell',3500],['exit','buy',3501]
 ]);
});

test('queue accepts only a marker from the authenticated paper session',async()=>{
 const state=createArena({ids:['TR-01'],capital:100,at:trade.openedAt});
 state.legs[0].recent.push(trade);
 const marker=tradeMarkers({id,rows:state.legs},'arena')[0];
 const db={async query(sql,args){
  if(sql.startsWith('SELECT *')){assert.deepEqual(args,[id,'owner']);return {rows:[{id,state}]};}
  if(sql.startsWith('INSERT')){
   const saved=JSON.parse(args[1]);
   assert.equal(saved.tradeReview.price,trade.entry);
   assert.equal(saved.tradeReview.queue,true);
   assert.equal(saved.note,'Review entry');
   return {rows:[{id:'review'}]};
  }
  return {rows:[]};
 }};
 const input={source:'arena',sessionId:id,key:marker.key,queue:true,note:'Review entry'};
 assert.deepEqual(await saveTradeReview(db,'owner',input),{id:'review',queued:true});
 await assert.rejects(()=>saveTradeReview(db,'owner',{...input,key:'forged'}),/no longer available/);
});
