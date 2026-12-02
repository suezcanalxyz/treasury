import test from 'node:test';import assert from 'node:assert/strict';
import {alignedChange,marketRegime} from '../lab/market-intelligence.mjs';
import {parseObservationBundle} from '../lab/market-observations.mjs';
const row=(series,observedAt,value)=>({series,value,observedAt,knownAt:observedAt+60000,source:'dukascopy_bid_archive',verified:true,cadence:'M15'});
test('historical close lag and stale/missing pairs are enforced',()=>{
 const a=[row('DXY',900000,100),row('DXY',1800000,99)];
 assert.equal(alignedChange(a,1800000),null);
 assert.equal(alignedChange(a,1860000).change,-1);
 assert.equal(alignedChange(a,3600000),null);
});
test('bond price proxy is distinct from yield and does not double count rates',()=>{
 const at=1860000,fast={atr:1,baseATR:1,fast:2,slow:1,regime:'trend_up'};
 const external={DXY:[row('DXY',900000,100),row('DXY',1800000,99)],USTBOND:[row('USTBOND',900000,100),row('USTBOND',1800000,101)]};
 assert.equal(parseObservationBundle({schema:1,observations:Object.values(external).flat()}).length,4);
 const r=marketRegime({fast,higher:fast,at,external});assert.equal(r.externalCoverage,2);assert.equal(r.externalDirection,1);assert.equal(r.external.yield10,null);
});
