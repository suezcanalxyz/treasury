import test from 'node:test';
import assert from 'node:assert/strict';
import {CHALLENGERS,MATCHED_CHALLENGERS,paperRiskBudget} from '../lab/challengers-v2.mjs';
import {evaluateExit,microTrendConfirmation,STRATEGIES} from '../lab/strategy-library.mjs';
test('all 29 challengers are isolated and paper only',()=>{assert.equal(CHALLENGERS.length,29);for(const s of CHALLENGERS){assert.equal(s.version,2);assert.equal(s.risk.riskPct,1);assert.equal(s.liveEligible,false);assert.equal(s.autoEligible,false);assert.notEqual(s.risk,STRATEGIES.find(x=>x.id===s.id).risk);}});
test('risk budget respects remaining capacity',()=>{assert.equal(paperRiskBudget(100,10),1);assert.equal(paperRiskBudget(100,.3),.3);assert.equal(paperRiskBudget(100,0),0);assert.equal(paperRiskBudget(NaN,10),0);});

test('V2 profile is independent of revision number',()=>{for(const s of CHALLENGERS)assert.equal(s.profile,'paper_v2');for(const s of STRATEGIES)assert.equal(s.profile,undefined);});
test('micro confirmation rejects flat bars and insufficient history',()=>{const bars=Array.from({length:60},(_,i)=>({t:i*60000,o:3500,h:3500,l:3500,c:3500}));assert.equal(microTrendConfirmation(bars,1),false);assert.equal(microTrendConfirmation(bars.slice(0,20),1),false);});
const position={side:1,entry:3500,openedAt:0,stopUsdPerOz:2,targetUsdPerOz:4,holdMin:8};
test('V2 gaps and expired positions are not retroactively labeled stop fills',()=>{const q={at:600000,bid:3490,ask:3490.2,slippagePerSide:.1};assert.equal(evaluateExit(position,q,{deadlineFirst:true,gap:true}).reason,'data_gap');assert.equal(evaluateExit(position,q,{deadlineFirst:true}).reason,'time_stop');assert.equal(evaluateExit(position,q).reason,'stop');});
test('V2 break-even includes modeled commission',()=>{const q={at:60000,bid:3502.2,ask:3502.4,slippagePerSide:.1};const x=evaluateExit(position,q,{deadlineFirst:true,commissionPerSide:.05});assert.equal(x.action,'hold');assert.equal(x.nextStop,3500.1);});

test('matched risk keeps every original risk budget and no execution eligibility',()=>{assert.equal(MATCHED_CHALLENGERS.length,29);for(const s of MATCHED_CHALLENGERS){const baseline=STRATEGIES.find(x=>x.id===s.id);assert.equal(s.risk.riskPct,baseline.risk.riskPct);assert.equal(s.fixedRisk,true);assert.equal(s.profile,'paper_v2');assert.equal(s.autoEligible,false);assert.equal(s.liveEligible,false);assert.equal(s.risk.stopATR,CHALLENGERS.find(x=>x.id===s.id).risk.stopATR);}});
