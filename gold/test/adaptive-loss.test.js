import test from 'node:test';import assert from 'node:assert/strict';
import {evaluateExit} from '../lab/strategy-library.mjs';
import {LOSS_IDS,EARLY_LOSS,GIVEBACK_LOSS,COMBINED_LOSS} from '../lab/loss-experiment.mjs';
import {OPTIMIZED_STRATEGIES} from '../lab/optimized-profile.mjs';
const at=Date.UTC(2026,0,5,12),M=60000,ctx={commissionPerSide:.05,deadlineFirst:true};
const p=(side,lc,mfe=.1)=>({side,entry:3500,openedAt:at,stopUsdPerOz:2,targetUsdPerOz:4,holdMin:30,entryRegime:'range',mfe,lossControl:lc});
const q=(side,move,dt)=>side===1?{at:at+dt,bid:3500+move+.1,ask:3500+move+.25,slippagePerSide:.1}:{at:at+dt,ask:3500-move-.1,bid:3500-move-.25,slippagePerSide:.1};
for(const side of [1,-1])test('causal early invalidation and giveback, both directions '+side,()=>{
 const lc={early:true,giveback:true,tf:1},a=p(side,lc),bar={t:at,o:3500,c:3500-side*.8};
 assert.equal(evaluateExit(a,q(side,-.8,30000),{...ctx,closedBar:bar}).action,'hold');
 assert.equal(evaluateExit(a,q(side,-.8,M),{...ctx,closedBar:{...bar,t:at-M}}).action,'hold');
 assert.equal(evaluateExit(a,q(side,-.8,M),{...ctx,closedBar:bar}).reason,'early_invalidation');
 assert.equal(evaluateExit(a,q(side,-.4,2*M),ctx).reason,'no_progress');
 const b=p(side,lc,1.2),r=evaluateExit(b,q(side,.15,2*M),ctx);assert.equal(r.reason,'profit_giveback');assert.ok(Math.abs(r.fill-(3500+side*.15))<1e-8);
 assert.equal(evaluateExit(b,q(side,-3,2*M),ctx).reason,'stop');
 assert.equal(evaluateExit(p(side,null,1.2),q(side,.15,2*M),ctx).action,'hold');
 assert.equal(evaluateExit(b,q(side,.15,2*M),{...ctx,gap:true}).reason,'data_gap');
});
test('frozen control and identical original risk, no UI or live promotion',()=>{for(const arm of [EARLY_LOSS,GIVEBACK_LOSS,COMBINED_LOSS])for(const s of arm){const b=OPTIMIZED_STRATEGIES.find(x=>x.id===s.id);assert.deepEqual(s.risk,b.risk);assert.equal(s.liveEligible,false);assert.equal(s.autoEligible,false);if(!LOSS_IDS.includes(s.id))assert.equal(s,b);else assert.ok(s.lossControl);}assert.ok(OPTIMIZED_STRATEGIES.every(s=>!s.lossControl));});
