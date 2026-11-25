import test from 'node:test';
import assert from 'node:assert/strict';
import {V3_CHALLENGERS,V3_IDS} from '../lab/challengers-v3.mjs';
import {MATCHED_CHALLENGERS} from '../lab/challengers-v2.mjs';
import {qualityConfirmation} from '../lab/strategy-library.mjs';
import {createArena,advanceArena,arenaSummary} from '../lab/arena.mjs';
test('V3 only alters predeclared candidates and preserves risk and paper isolation',()=>{assert.equal(V3_CHALLENGERS.length,29);for(const s of V3_CHALLENGERS){const b=MATCHED_CHALLENGERS.find(x=>x.id===s.id);assert.deepEqual(s.risk,b.risk);assert.equal(s.autoEligible,false);assert.equal(s.liveEligible,false);assert.equal(s.qualityFilter===true,V3_IDS.includes(s.id));}});
test('quality requires favorable closed candle and cost; symmetric short',()=>{const x={p:{o:100,h:102,l:99,c:101.8},atr:2,baseATR:2,rsi:60};assert.equal(qualityConfirmation('TR',x,1,.1,2),true);assert.equal(qualityConfirmation('TR',x,1,.3,2),false);assert.equal(qualityConfirmation('TR',x,-1,.1,2),false);assert.equal(qualityConfirmation('TR',{...x,p:{o:102,h:103,l:100,c:100.2},rsi:40},-1,.1,2),true);assert.equal(qualityConfirmation('TR',{...x,baseATR:.5},1,.1,2),false);});
test('stress is historical only and uses worse actual marks and fees',()=>{const at=Date.UTC(2026,0,5,12),run=mode=>{const a=createArena({ids:['TR-01'],capital:100,at});a.mode=mode;a.researchCostStress=true;a.legs[0].position={side:1,entry:3500,openedAt:at,ounces:.02,stopUsdPerOz:2,targetUsdPerOz:3,holdMin:30};advanceArena(a,{at:at+1000,bid:3495,ask:3495.15});return arenaSummary(a);};const normal=run('paper_v2_matched'),stress=run('historical_price_only');assert.equal(normal.costs.slippagePerSide,.1);assert.equal(stress.costs.slippagePerSide,.25);assert.ok(stress.realized<normal.realized);});
