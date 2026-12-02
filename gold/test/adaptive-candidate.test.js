import test from 'node:test';
import assert from 'node:assert/strict';
import {ENTRY_CANDIDATES,entryThresholds,ADAPTIVE_POLICY,adaptiveEntry} from '../lab/adaptive-engine.mjs';
test('candidate thresholds remain strategy-specific and risk is unchanged',()=>{
 assert.equal(Object.keys(ENTRY_CANDIDATES).length,14);
 assert.equal(entryThresholds('SC-01').pullOnly,true);
 assert.equal(entryThresholds('BO-06').retest,true);
 assert.equal(entryThresholds('IM-03').spread,.35);
 assert.equal(ADAPTIVE_POLICY.maxRiskFraction,.003);
 assert.equal(ADAPTIVE_POLICY.dailyLossFraction,.01);
 assert.equal(ADAPTIVE_POLICY.drawdownFraction,.03);
});
test('candidate rejects crossed quotes and insufficient history',()=>{
 const s={id:'SC-01',signal:'pullback',risk:{stopATR:1},params:{}};
 const x={p:{h:101,l:99,o:99.5,c:100},atr:2,baseATR:2,regime:'trend_up',rsi:55};
 assert.equal(adaptiveEntry(s,x,[],x,{bid:100,ask:99},.1).side,0);
 assert.equal(adaptiveEntry(s,x,[],x,{bid:100,ask:100.1},.1).reason,'adaptive_insufficient_history');
});
