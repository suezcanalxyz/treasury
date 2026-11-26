import test from 'node:test';import assert from 'node:assert/strict';
import {horizonConfig,transformHorizonSignal} from '../lab/direction-horizon.mjs';
import {evaluateExit} from '../lab/strategy-library.mjs';
test('reverse changes only direction and duration; distances and risk unchanged',()=>{
 const s={side:1,stopUsdPerOz:2,targetUsdPerOz:4,estimatedCostUsdPerOz:.2,risk:{riskPct:.1,holdMin:5}};
 const t=transformHorizonSignal(s,horizonConfig('reverse',60));
 assert.equal(t.side,-1);assert.equal(t.risk.holdMin,60);assert.equal(t.stopUsdPerOz,2);assert.equal(t.targetUsdPerOz,4);assert.equal(t.risk.riskPct,.1);assert.equal(s.side,1);assert.equal(s.risk.holdMin,5);
 assert.throws(()=>horizonConfig('reverse',120));
});
test('research hard exit retains stop, target, risk and deadline',()=>{
 const p={side:-1,entry:100,openedAt:0,stopUsdPerOz:2,targetUsdPerOz:4,holdMin:15,researchHardExit:true,adaptive:{setup:'trend',tf:1},mfe:3};
 const q=(at,bid,ask)=>({at,bid,ask,slippagePerSide:0}),ctx={commissionPerSide:.05};
 assert.equal(evaluateExit(p,q(60000,101,101.1),ctx).action,'hold');
 assert.equal(evaluateExit(p,q(60000,102,102.1),ctx).reason,'stop');
 assert.equal(evaluateExit(p,q(60000,95,95.9),ctx).reason,'target');
 assert.equal(evaluateExit(p,q(900000,100,100.1),ctx).reason,'time_stop');
 assert.equal(evaluateExit(p,q(60000,100,100.1),{...ctx,forceFlat:true}).reason,'risk_flat');
});
