import test from 'node:test';
import assert from 'node:assert/strict';
import {STRATEGIES,DESKS,evaluate,features,sizeResearch,evaluateExit} from '../lab/strategy-library.mjs';
const at=Date.UTC(2026,10,24,15,0);
const series=(tf=5)=>Array.from({length:100},(_,i)=>{const c=3500+i*.25;return {t:at-(100-i)*tf*60000,o:c-.15,h:c+.3,l:c-.4,c};});
const ev={observedAt:at-1000,knownAt:at-500,verified:true};
const input={at,bid:3524.8,ask:3524.9,quoteAt:at-1000,bars:series(),riskState:{allowed:true},context:{market:{...ev,open:true,rollover:false,holidayUnverified:false},calendar:{...ev,coverageUntil:at+86400000,blackout:false},costs:{slippagePerSide:.01,commissionPerSide:.01}}};
test('eight families have unique immutable research-only variants and desks',()=>{
 assert.equal(STRATEGIES.length,29);assert.equal(new Set(STRATEGIES.map(s=>s.family)).size,8);assert.equal(new Set(STRATEGIES.map(s=>s.id)).size,29);
 for(const s of STRATEGIES){assert.ok(s.desk in DESKS);assert.equal(s.autoEligible,false);assert.equal(s.liveEligible,false);assert.ok(Object.isFrozen(s));assert.ok(Object.isFrozen(s.risk));}
});
test('all variants abstain on missing market evidence or portfolio gate',()=>{
 for(const s of STRATEGIES){assert.equal(evaluate(s.id,{...input,context:{}}).reason,'market_calendar_unverified_or_closed');}
 assert.equal(evaluate('TR-01',{...input,riskState:{}}).reason,'portfolio_risk_unverified_or_blocked');
 assert.equal(evaluate('TR-01',{...input,context:{...input.context,calendar:{...ev}}}).reason,'macro_calendar_unverified');
});
test('causal closed bars, no stale or future quote, no missing last bars',()=>{
 assert.equal(evaluate('TR-01',{...input,quoteAt:at+1}).reason,'stale_or_invalid_quote');
 assert.equal(evaluate('TR-01',{...input,quoteAt:at-16000}).reason,'stale_or_invalid_quote');
 assert.equal(evaluate('TR-01',{...input,bars:[...series(),{...series().at(-1),t:at}]}).reason,'warmup_or_bar_gap');
 const gap=series();gap.splice(-5,1);assert.equal(evaluate('TR-01',{...input,bars:gap}).reason,'warmup_or_bar_gap');
 assert.equal(evaluate('TR-01',{...input,context:{...input.context,calendar:{...input.context.calendar,knownAt:at+1}}}).reason,'macro_calendar_unverified');
});
test('expensive spread blocks small targets; desk uses local time',()=>{
 assert.equal(evaluate('TR-01',{...input,ask:3530}).reason,'cost_gate');
 assert.equal(evaluate('TR-02',input).reason,'outside_desk');
 assert.equal(evaluate('TR-01',{...input,context:{...input.context,calendar:{...input.context.calendar,blackout:true}}}).reason,'macro_blackout');
});
test('no data substitutes for real futures volume, event release or intermarket',()=>{
 const x={...input,context:{...input.context,costs:{slippagePerSide:0,commissionPerSide:0}},bid:3524.89,ask:3524.9};
 assert.equal(evaluate('MR-04',x).reason,'futures_vwap_unavailable');
 assert.equal(evaluate('EV-01',x).reason,'event_evidence_unavailable');
 assert.equal(evaluate('IM-01',{...x,bars:series(15)}).reason,'intermarket_evidence_unavailable');
});
test('risk rounding refuses minimum lot, margin and portfolio limits',()=>{
 const p={equity:100,riskPct:.25,stopUsdPerOz:2,costUsdPerOz:.5,price:3550,contractOz:100,minLots:.01,stepLots:.01,maxLots:1,availableMargin:100,marginPerLot:1000,aggregateRiskRemaining:1};
 assert.equal(sizeResearch(p).lots,0);assert.equal(sizeResearch({...p,equity:10000,aggregateRiskRemaining:25}).lots,.1);
 assert.equal(sizeResearch({...p,equity:10000,aggregateRiskRemaining:25,availableMargin:5}).lots,0);
});
test('exits use gap quote not requested stop; trailing is monotone and never loosens',()=>{
 const p={side:1,entry:3500,openedAt:at-60000,stopUsdPerOz:2,targetUsdPerOz:10,holdMin:30,trailATR:2};
 assert.deepEqual(evaluateExit(p,{at,bid:3495,ask:3495.2,slippagePerSide:.1}),{action:'close',reason:'stop',fill:3494.9});
 const q={at,bid:3504,ask:3504.2,slippagePerSide:0};
 assert.equal(evaluateExit(p,q,{closedATR:1,closedATRKnownAt:at}).nextStop,3502);
 assert.equal(evaluateExit({...p,armedStop:3502},q,{closedATR:2,closedATRKnownAt:at}).nextStop,3502);
});
