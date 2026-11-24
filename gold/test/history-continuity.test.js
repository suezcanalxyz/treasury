import test from 'node:test';
import assert from 'node:assert/strict';
import {scheduledClosed,knownClosureBetween,calibrateClock,regimeStart,loadCalibratedHistory} from '../lab/history-continuity.mjs';
import {validBars,evaluatePriceOnly} from '../lab/strategy-library.mjs';
import {brokerSeed,createArena,refreshArenaHistory,advanceArena} from '../lab/arena.mjs';
import {validateBars} from '../history-archive.js';
const M=60000,H=60*M,at=Date.UTC(2026,10,24,23,5);
const b=t=>({t,o:3500,h:3501,l:3499,c:3500});
test('calibration requires sufficient unique agreement and fails closed on conflicting evidence',()=>{
 assert.equal(calibrateClock([{offset_seconds:7200,n:11,matches:11}]),null);
 assert.equal(calibrateClock([{offset_seconds:0,n:100,matches:99},{offset_seconds:7200,n:100,matches:98}]),null);
 assert.deepEqual(calibrateClock([{offset_seconds:0,n:240,matches:3},{offset_seconds:7200,n:234,matches:234}]),{offsetSeconds:7200,matched:234,compared:234});
 assert.equal(regimeStart(at),Date.UTC(2026,10,2));
});
test('known winter market closure is skipped only in calibrated paper research, not an intraday gap',()=>{
 const bars=[];for(let t=at-8*H;t<at;t+=5*M)if(!scheduledClosed(t))bars.push(b(t));
 assert.equal(validBars(bars,5,at,60,false),false);
 assert.equal(validBars(bars,5,at,60,true),true);
 const gap=bars.filter(x=>x.t!==Date.UTC(2026,10,24,20,55));
 assert.equal(validBars(gap,5,at,60,true),false);
 assert.equal(knownClosureBetween(Date.UTC(2026,10,24,21),Date.UTC(2026,10,24,23),5*M),true);
 assert.equal(knownClosureBetween(Date.UTC(2026,10,24,20,55),Date.UTC(2026,10,24,23),5*M),false);
});
test('H4 seed can aggregate a known short session bucket but rejects a missing trading hour',()=>{
 const t=Date.UTC(2026,10,24,20),r=x=>({resolution:'H1',bar_at:new Date(x),open_price:3500,high_price:3501,low_price:3499,close_price:3500});
 assert.equal(brokerSeed([r(t),r(t+3*H)],t+4*H,true)[240].length,1);
 assert.equal(brokerSeed([r(t)],t+4*H,true)[240].length,0);
 assert.equal(brokerSeed([r(t),r(t+3*H)],t+4*H,false)[240].length,0);
});
test('active migration replaces misclocked seed, merges native past data without changing positions or capital',()=>{
 const start=Date.UTC(2026,10,24,22,55),state=createArena({ids:['TR-01'],capital:100,at:start,seed:{5:[b(start-5*M)]}});state.legs[0].realized=1;
 const rows=[];for(let t=at-8*H;t<at;t+=M)if(!scheduledClosed(t))rows.push({resolution:'M1',bar_at:new Date(t),open_price:3500,high_price:3501,low_price:3499,close_price:3500});
 refreshArenaHistory(state,{rows,clock:{offsetSeconds:7200,regimeFrom:regimeStart(at)},calendar:true},at);
 assert.ok(state.bars[5].closed.length>=60);assert.equal(validBars(state.bars[5].closed,5,at,60,true),true);assert.ok(!state.bars[5].closed.some(x=>x.t===start-5*M));assert.equal(state.legs[0].realized,1);assert.equal(state.quotes,0);assert.equal(state.historyPolicy.calendar,true);
 advanceArena(state,{at:at+1000,bid:3500,ask:3500.6});assert.equal(state.quotes,1);
});
test('raw future native timestamp accepted only with explicit proven offset, never future actual candle',()=>{
 const r=t=>({resolution:'M1',bars:[[t,3500,3501,3499,3500]]});
 assert.throws(()=>validateBars(r(at+H),at));
 assert.equal(validateBars(r(at+H),at,7200).length,1);
 assert.throws(()=>validateBars(r(at+2*H),at,7200));
 assert.throws(()=>validateBars(r(at+H),at,3600));
});
test('history loader refuses uncorroborated clock, bounds queries by decision time and supplements native gaps',async()=>{
 const calls=[],db={query:async(sql,args)=>{calls.push([sql,args]);if(sql.startsWith('WITH q AS'))return {rows:[{offset_seconds:7200,n:234,matches:234}]};return {rows:[]};}};
 const h=await loadCalibratedHistory(db,'wallet',at,'MetaQuotes-Demo');assert.equal(h.clock.offsetSeconds,7200);assert.equal(h.calendar,true);assert.equal(calls[1][1][1].getTime(),at);assert.match(calls[1][0],/received_at<=\$2/);assert.match(calls[2][0],/interval '30 seconds'/);
 const no=await loadCalibratedHistory({query:async()=>({rows:[]})},'wallet',at,'MetaQuotes-Demo');assert.equal(no.clock,null);assert.deepEqual(no.rows,[]);
});
