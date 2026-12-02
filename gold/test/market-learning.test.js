import test from 'node:test';import assert from 'node:assert/strict';
import {learningFeatures,observeOutcome,forecastOutcome,rankCandidates} from '../lab/market-learning.mjs';
import {parseObservationBundle,observationCursor} from '../lab/market-observations.mjs';
import {fetchBlsMonthly} from '../lab/market-feeds.mjs';
test('learning is cold-start neutral, context-specific and uses closed outcomes',()=>{
 const f=learningFeatures({side:1,regime:'trend_up',estimatedCostUsdPerOz:.1,targetUsdPerOz:2}),m={};
 assert.equal(forecastOutcome(m,f).meanR,0);observeOutcome(m,f,1);assert.ok(forecastOutcome(m,f).meanR>0);
 assert.equal(forecastOutcome(m,{...f,side:-1}).n,0);
 assert.equal(rankCandidates([{id:'b',forecast:{meanR:0},costFraction:.1},{id:'a',forecast:{meanR:.1},costFraction:.2}])[0].id,'a');
});
test('observation cursor excludes future receipts and refuses daily proxy for intraday index',()=>{
 const r={series:'DXY',value:100,observedAt:900000,knownAt:900010,cadence:'M15',source:'broker',verified:true};
 const cursor=observationCursor(parseObservationBundle({schema:1,observations:[r]}));
 assert.equal(cursor(900000).external.DXY,undefined);assert.equal(cursor(900010).external.DXY.length,1);
 assert.throws(()=>parseObservationBundle({schema:1,observations:[{...r,source:'FRED',cadence:'daily'}]}));
});
test('BLS monthly values are context only, not macro surprises',async()=>{
 const r=await fetchBlsMonthly({fetcher:async()=>({ok:true,json:async()=>({status:'REQUEST_SUCCEEDED',Results:{series:[{data:[{year:'2025',period:'M01',value:'123'},{year:'2025',period:'M13',value:'123'}]}]}})})});
 assert.equal(r.observations.length,3);assert.ok(r.observations.every(x=>x.contextOnly&&x.knownAt>x.observedAt));
});
