import test from 'node:test';
import assert from 'node:assert/strict';
import {createSignalRegistry} from '../lab/signal-registry.mjs';
import {evaluateArenaSignal} from '../lab/arena-signal-adapters.mjs';
import {STRATEGIES,evaluatePriceOnly} from '../lab/strategy-library.mjs';
import {createArena,COSTS} from '../lab/arena.mjs';
test('registry blocks unknown engines, missing feed and future evidence',()=>{
 const r=createSignalRegistry({x:()=>({side:1})});
 const c={asOf:100,bars:[{closedAt:100}],feedReady:true};
 assert.equal(r.evaluate({engine:'unknown'},c).reason,'engine_not_registered');
 assert.equal(r.evaluate({engine:'x'},{...c,feedReady:false}).reason,'feed_not_ready');
 assert.equal(r.evaluate({engine:'x'},{...c,bars:[{closedAt:101}]}).reason,'unclosed_or_future_bar');
 assert.equal(r.evaluate({engine:'x'},c).executionEnabled,false);
});
test('existing price-only strategies preserve direct evaluator results',()=>{
 const at=Date.UTC(2026,10,24,12),q={at,bid:3500,ask:3500.15};
 const seed=Object.fromEntries([1,5,15,60,240].map(tf=>[tf,Array.from({length:100},(_,i)=>{const c=3400+i;return {t:at-(100-i)*tf*60000,o:c-.5,h:c+1,l:c-1,c}})]));
 for(const s of STRATEGIES){
  const state=createArena({ids:[s.id],capital:100,at,seed});
  const higher=s.tf===60?240:60,frame=s.tf===1?5:s.tf===5?15:s.tf===15?60:240;
  const input={...q,quoteAt:at,bars:state.bars[s.tf].closed,context:{costs:COSTS,higherBars:state.bars[higher].closed,microHigherBars:state.bars[5].closed,adaptiveHigherBars:state.bars[frame].closed,historyCalendar:false,intermarket:null},riskState:{allowed:true}};
  assert.deepEqual(evaluateArenaSignal({definition:s,id:s.id,state,quote:q,costs:COSTS,externalSignal:null,intra:false,higher}),{...evaluatePriceOnly(s.id,input,s),executionEnabled:false},s.id);
 }
});

test('legacy dispatch matches original unseeded transition, persists through arena',async()=>{
 const {LIBRARY}=await import('../lab/library-review.mjs');
 const {advanceResearchPaper}=await import('../lab/paper-basket.js');
 const {advanceArenaLegacy}=await import('../lab/arena-signal-adapters.mjs');
 const {advanceArena}=await import('../lab/arena.mjs');
 const at=Date.UTC(2026,10,24,12),q={at:at+1000,bid:3500,ask:3500.15};
 for(const s of LIBRARY.filter(s=>s.signal==='legacy_gold')){
  const state=createArena({ids:[s.id],capital:100,at});
  const settings={engine:'gold-research-v1',candidateId:s.id,libraryRisk:{riskPct:s.risk.riskPct,atrMultiple:s.risk.stopATR,targetR:s.risk.targetR,maxHoldMinutes:s.risk.holdMin,maxSpreadFraction:s.risk.maxCostFraction}};
  const expected=advanceResearchPaper(null,settings,100,{...q,symbol:'XAUUSD'},q.at);
  const result=advanceArenaLegacy({definition:s,state,quote:q,previous:null});
  assert.deepEqual(result.next,expected,s.id);assert.equal(result.executionEnabled,false);
  advanceArena(state,q);assert.deepEqual(state.legs[0].legacyState,expected,s.id);
 }
});
test('intrabar dispatch preserves direct evaluator on identical quote history',async()=>{
 const {INTRABAR_STRATEGIES,intrabarEntry}=await import('../lab/intrabar.mjs');
 const at=Date.UTC(2026,10,24,12),q={at,bid:3500,ask:3500.15};
 for(const s of INTRABAR_STRATEGIES){
  const state=createArena({ids:[s.id],capital:100,at});
  state.intrabarQuotes=[];
  assert.deepEqual(evaluateArenaSignal({definition:s,id:s.id,state,quote:q,costs:COSTS,externalSignal:null,intra:true,higher:60}),{...intrabarEntry(s,[],q,COSTS),executionEnabled:false},s.id);
 }
});

test('unregistered and malformed adapters cannot grant execution',()=>{
 assert.throws(()=>createSignalRegistry({bad:42}),TypeError);
 const r=createSignalRegistry({bad:()=>null,async:async()=>({side:1}),pretend:()=>({executionEnabled:true,side:1})});
 const ctx={asOf:100,bars:[],feedReady:true};
 assert.deepEqual(r.engines(),['bad','async','pretend']);
 for(const engine of ['bad','async'])assert.deepEqual(r.evaluate({engine},ctx),{eligible:false,reason:'invalid_adapter_result',executionEnabled:false});
 assert.equal(r.evaluate({engine:'pretend'},ctx).executionEnabled,false);
 assert.equal(r.evaluate({engine:'pretend'},{...ctx,bars:[null]}).reason,'unclosed_or_future_bar');
});
