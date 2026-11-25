import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateExit} from '../lab/strategy-library.mjs';
import {OPTIMIZED_STRATEGIES,PROFIT_PROTECTION} from '../lab/optimized-profile.mjs';
import {V3_CHALLENGERS} from '../lab/challengers-v3.mjs';
const at=Date.UTC(2026,0,5,12),ctx={commissionPerSide:.05,deadlineFirst:true};
const make=side=>({side,entry:3500,openedAt:at,stopUsdPerOz:2,targetUsdPerOz:4,holdMin:30,protection:PROFIT_PROTECTION});
const q=(side,move,dt=1000)=>side===1?{at:at+dt,bid:3500+move+.1,ask:3500+move+.25,slippagePerSide:.1}:{at:at+dt,ask:3500-move-.1,bid:3500-move-.25,slippagePerSide:.1};
for(const side of [1,-1])test('protection monotonic and fills on next actual quote '+side,()=>{
 const p=make(side),a=evaluateExit(p,q(side,.5),ctx);assert.equal(a.nextStop,3500-side*2);
 const b=evaluateExit(p,q(side,1.4),ctx);assert.equal(b.action,'hold');assert.ok(Math.abs(b.nextStop-(3500+side*.2))<1e-8);
 p.armedStop=b.nextStop;const c=evaluateExit(p,q(side,2.5,2000),ctx);assert.ok(side*(c.nextStop-b.nextStop)>0);
 p.armedStop=c.nextStop;const d=evaluateExit(p,q(side,1.7,3000),ctx);assert.equal(d.action,'hold');assert.equal(d.nextStop,p.armedStop);
 const e=evaluateExit(p,q(side,-.5,4000),ctx);assert.equal(e.reason,'protected_stop');assert.ok(Math.abs(e.fill-(3500-side*.5))<1e-8);
});
test('initial loss, gap and legacy rules remain intact',()=>{const p=make(1);assert.equal(evaluateExit(p,q(1,-2.2),ctx).reason,'stop');assert.equal(evaluateExit(p,q(1,1.4),{...ctx,gap:true}).reason,'data_gap');const old={...p,protection:null};assert.equal(evaluateExit(old,q(1,1.4),ctx).nextStop,3498);});
test('all optimized definitions preserve entry parameters and original risk',()=>{assert.equal(OPTIMIZED_STRATEGIES.length,29);for(const s of OPTIMIZED_STRATEGIES){const {protection,sessionAwareHold,externalSilver,...rest}=s;if(s.id==='IM-02')assert.equal(externalSilver,true);else assert.equal(externalSilver,undefined);if(s.family==='SW')assert.equal(sessionAwareHold,true);else assert.equal(sessionAwareHold,undefined);assert.deepEqual(rest,V3_CHALLENGERS.find(x=>x.id===s.id));assert.equal(s.autoEligible,false);assert.equal(s.liveEligible,false);}});
