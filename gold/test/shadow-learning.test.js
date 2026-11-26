import test from 'node:test';import assert from 'node:assert/strict';
import {createArena,advanceArena} from '../lab/arena.mjs';
import {ADAPTIVE_STRATEGIES} from '../lab/optimized-profile.mjs';
import {forecastOutcome,observeOutcome} from '../lab/market-learning.mjs';
test('shadow state is isolated from portfolio state and learning is closed-outcome only',()=>{
 const ids=['TR-01'],at=Date.UTC(2026,10,25,12);
 const real=createArena({ids,capital:100,at,definitions:ADAPTIVE_STRATEGIES});
 const shadow=createArena({ids,capital:100,at,definitions:ADAPTIVE_STRATEGIES});
 shadow.mode='historical_price_only';shadow.adaptivePolicy='adaptive_v1';shadow.researchShadowIndependent=true;
 const model=shadow.legs[0].marketLearning={};real.researchShadowModels={'TR-01':model};
 const f={regime:'trend_up',side:1,costBand:'low'};
 advanceArena(shadow,{at:at+1000,bid:3500,ask:3500.1});
 assert.equal(forecastOutcome(model,f).n,0);assert.equal(real.quotes,0);assert.equal(real.legs[0].trades,0);
 observeOutcome(model,f,1);assert.equal(forecastOutcome(real.researchShadowModels['TR-01'],f).n,1);
 assert.equal(real.legs[0].realized,0);
});
