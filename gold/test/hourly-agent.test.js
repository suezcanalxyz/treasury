import test from 'node:test';
import assert from 'node:assert/strict';
import {draftWithProposal,parseHourlyBrief} from '../hourly-agent.js';
const id='12345678-1234-1234-1234-123456789abc';
const proposal={draftId:id,revision:2,field:'maxSpread',before:0.4,after:0.3,reason:'Observed spread widened on 16 bars'};
test('an hourly brief only exposes a supported parameter change with evidence',()=>{
 const parse=p=>parseHourlyBrief(JSON.stringify({summary:'Spread widened',bullets:['12 observations'],proposal:p}));
 assert.deepEqual(parse(proposal).proposal,proposal);
 assert.equal(parse({...proposal,field:'owner'}).proposal,null);
 assert.equal(parse({...proposal,after:1001}).proposal,null);
 assert.equal(parse({...proposal,reason:''}).proposal,null);
 assert.equal(parseHourlyBrief('not JSON'),null);
});
test('approval checks the current value and preserves unrelated draft fields',()=>{
 const draft={title:'Test',maxSpread:0.4,riskPct:0.5};
 const updated=draftWithProposal(draft,proposal);
 assert.equal(updated.maxSpread,0.3);
 assert.equal(updated.riskPct,0.5);
 assert.equal(draft.maxSpread,0.4);
 assert.throws(()=>draftWithProposal({...draft,maxSpread:0.2},proposal),/changed/);
});
test('an hourly job is claimed only when the account opts in and the node supports it',async()=>{
 const {nodeAgent}=await import('../local-agent.js');
 const previous=process.env.TREASURY_ADMIN_SUBJECT;
 process.env.TREASURY_ADMIN_SUBJECT='owner';
 try{
  for(const [enabled,capable] of [[false,true],[true,false],[true,true]]){
   const seen=[];
   const db={async query(sql,args){
    seen.push({sql,args});
    if(sql.startsWith('SELECT subject,generation'))return {rows:[{subject:'owner',generation:'g'}]};
    if(sql.startsWith('SELECT generation,('))return {rows:[{generation:'g',persistent:true,background_enabled:enabled}]};
    return {rows:[]};
   },release(){}};
   await nodeAgent({connect:async()=>db},'a'.repeat(43),{action:'poll',model:'qwen3:1.7b',background:capable});
   assert.equal(seen.some(x=>x.sql.includes("SELECT $1,$2,'hourly'")),enabled&&capable);
   assert.equal(seen.find(x=>x.sql.includes('RETURNING id,question,kind')).args[2],enabled&&capable);
  }
 }finally{
  if(previous===undefined)delete process.env.TREASURY_ADMIN_SUBJECT;
  else process.env.TREASURY_ADMIN_SUBJECT=previous;
 }
});
test('hourly fingerprint excludes fetch timestamps and changes when evidence changes',async()=>{
 const {hourlyEvidenceKey}=await import('../hourly-agent.js');
 const state={asOf:'first',news:{updatedAt:'first',items:[{id:'N1',title:'Fed decision'}],stale:false},market:{bid:4100,tickAt:'a'},editableDrafts:[{id:'draft',revision:2}]};
 assert.equal(hourlyEvidenceKey(state),hourlyEvidenceKey({...state,asOf:'later',news:{...state.news,updatedAt:'later'}}));
 assert.notEqual(hourlyEvidenceKey(state),hourlyEvidenceKey({...state,market:{...state.market,bid:4102}}));
 assert.notEqual(hourlyEvidenceKey(state),hourlyEvidenceKey({...state,editableDrafts:[{id:'draft',revision:3}]}));
});
