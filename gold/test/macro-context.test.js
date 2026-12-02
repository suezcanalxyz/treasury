import test from 'node:test';import assert from 'node:assert/strict';
import {macroContextFeatures} from '../lab/market-intelligence.mjs';
import {observeOutcome,forecastOutcome,qualityEvidence} from '../lab/market-learning.mjs';
import {parseObservationBundle,observationCursor} from '../lab/market-observations.mjs';
test('official daily values are unavailable before conservative receipt',()=>{
 const r={series:'UST_REAL10_CHANGE',value:.08,observedAt:0,knownAt:172800000,cadence:'daily',source:'US_TREASURY_XML',verified:true,contextOnly:true};
 const cursor=observationCursor(parseObservationBundle({schema:1,observations:[r]}));
 assert.equal(macroContextFeatures(cursor(1).daily,{},1).rates,'unknown');
 assert.equal(macroContextFeatures(cursor(r.knownAt).daily,{},r.knownAt).rates,'rising');
});
test('context learns observed outcomes separately and does not double count base quality samples',()=>{
 const m={},f={regime:'range',side:1,costBand:'low',macroContext:{coverage:1,rateSource:'UST_REAL10_CHANGE',rates:'falling',risk:'unknown'}};
 for(let i=0;i<25;i++)observeOutcome(m,f,1);
 assert.equal(forecastOutcome(m,f).contextN,25);
 assert.equal(forecastOutcome(m,{...f,macroContext:{...f.macroContext,rates:'rising'}}).contextN,0);
 assert.equal(qualityEvidence(m,f).n,25);
});
