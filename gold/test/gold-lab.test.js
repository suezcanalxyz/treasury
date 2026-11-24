import test from 'node:test';
import assert from 'node:assert/strict';
import {GoldResearch,sessionOpen,validateGoldConfig} from '../lab/momentum.js';
const at=s=>Date.parse(s);
test('session uses local time with DST rather than fixed UTC',()=>{
 assert.equal(sessionOpen(at('2026-08-03T07:10:00Z')),true);
 assert.equal(sessionOpen(at('2026-11-23T07:10:00Z')),false);
 assert.equal(sessionOpen(at('2026-11-23T13:10:00Z')),true);
});
test('bounded risk parameters and contract constraints',()=>{
 assert.throws(()=>validateGoldConfig({riskPct:1}),RangeError);
 assert.throws(()=>validateGoldConfig({stepOz:2,maxLots:.01,contractOz:100}),RangeError);
 assert.throws(()=>validateGoldConfig({macroFilter:'false'}),RangeError);
});
test('rejects invalid ticks and out-of-order timestamps',()=>{
 const g=new GoldResearch();
 assert.throws(()=>g.tick({at:1,bid:10,ask:9}),RangeError);
 g.tick({at:2,bid:10,ask:11});
 assert.throws(()=>g.tick({at:1,bid:10,ask:11}),RangeError);
});
function warm(g){
 const start=at('2026-11-02T00:00:00Z');
 for(let n=0;n<15*24*60;n++){
  const t=start+n*60000;
  const p=3500+n*.006;
  g.tick({at:t,bid:p-.025,ask:p+.025});
 }
}
test('unverified macro calendar prevents all new positions',()=>{
 const g=new GoldResearch({capital:10000,config:{macroFilter:true}});
 warm(g);
 assert.equal(g.finish().tradeCount,0);
 assert.ok(g.decisions.calendar_unverified>0);
});
test('trend replay enters only after closed breakout and records paper P&L',()=>{
 const from=at('2026-11-12T00:00:00Z');
 const g=new GoldResearch({capital:10000,from,config:{macroFilter:false}});
 warm(g);
 const r=g.finish();
 assert.ok(r.tradeCount>0);
 assert.ok(r.trades.every(t=>t.entryAt>=from&&t.entryAt>=t.signalBar+900000&&t.ounces>0));
 assert.equal(r.validation,'not_validated');
 assert.ok(Math.abs(r.netPnl-r.trades.reduce((s,t)=>s+t.pnl,0))<1e-8);
});
test('risk sizing refuses an unaffordable minimum broker volume',()=>{
 const g=new GoldResearch({capital:100,config:{macroFilter:false,allowFractional:false,minOz:1,stepOz:1}});
 warm(g);
 assert.equal(g.finish().tradeCount,0);
 assert.ok(g.decisions.min_size>0);
});
