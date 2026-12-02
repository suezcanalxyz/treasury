import test from 'node:test';
import assert from 'node:assert/strict';
import {alignedChange,knownObservations,marketRegime,regimeCompatibility} from '../lab/market-intelligence.mjs';
import {fetchFredDaily,FRED_SERIES} from '../lab/market-feeds.mjs';
test('point-in-time external observations reject future receipt and mismatched bars',()=>{
 const at=1800000,rows=[{value:100,observedAt:900000,knownAt:900001,verified:true},{value:99,observedAt:at,knownAt:at,verified:true},{value:200,observedAt:at,knownAt:at+1,verified:true}];
 assert.equal(alignedChange(rows,at).change,-1);
 assert.equal(knownObservations(rows,at,1800000).length,2);
 assert.equal(alignedChange(rows.slice(1),at),null);
});
test('regime requires aligned trends and does not manufacture missing external votes',()=>{
 const fast={atr:1,baseATR:1,fast:2,slow:1,regime:'trend_up'};
 const r=marketRegime({fast,higher:fast,at:1800000});
 assert.equal(r.regime,'trend_up');assert.equal(r.externalDirection,null);assert.equal(regimeCompatibility('MR',r.regime),'observe');
});
test('daily FRED adapter is opt-in, preserves receipt, excludes missing values',async()=>{
 assert.equal((await fetchFredDaily()).status,'not_configured');
 const asOf=Date.now();const date=new Date(asOf-86400000).toISOString().slice(0,10);
 const r=await fetchFredDaily({apiKey:'mock',asOf,fetcher:async()=>({ok:true,json:async()=>({observations:[{date,value:'4.2'},{date,value:'.'}]})})});
 assert.equal(r.observations.length,FRED_SERIES.length);
 assert.ok(r.observations.every(x=>x.contextOnly&&x.knownAt>=asOf));
});
