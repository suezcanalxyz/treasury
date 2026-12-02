import test from 'node:test';
import assert from 'node:assert/strict';
import {wilderADX,wilderATR,candidateGate,openResearchPosition,onResearchTick,markResearchEquity,promotionReview} from '../lab/goldflow-v2-research.mjs';
import {variants,lowerTimeframeConfirmation,discountFvgConfirmation,risingAdxConfirmation,partialTargetPlan} from '../lab/goldflow-v3-experiments.mjs';
const t=Date.parse('2026-11-30T10:00:00Z');
const c={side:'long',breakType:'CHoCH',mitigated:true,signalClose:t,entryTime:t,h4Available:t,d1Available:t,structureAvailable:t-1,obAvailable:t-1,h4:'long',d1:'long',adx:23,atr:2,obLow:99,obHigh:101,swingLow:98,swingHigh:105,newsCoverageVerified:true,newsTimes:[]};
const a={equity:10000,dayStart:10000,dayPnl:0,openCount:0,halted:false};
const spec={verified:true,contractSize:100,lotStep:.01,minLot:.01,maxLot:100,commissionRoundtrip:0};
const q={at:t,bid:100,ask:100.2};
test('causal indicator warmup and prefix invariance',()=>{
 const b=Array.from({length:40},(_,i)=>({high:100+i,low:98+i,close:99+i}));
 assert.equal(wilderADX(b)[26],null);assert.equal(wilderADX(b)[27],100);assert.equal(wilderATR(b)[13],2);
 assert.deepEqual(wilderADX(b.slice(0,30)),wilderADX(b).slice(0,30));
 assert.deepEqual(wilderATR(b.slice(0,30)),wilderATR(b).slice(0,30));
});
test('strict ADX, causal context, exact UTC windows and news coverage',()=>{
 assert.equal(candidateGate(c).ok,true);
 for(const patch of [{adx:22},{h4Available:t+1},{d1:'short'},{newsCoverageVerified:false},{newsTimes:[t+1800000]}])assert.equal(candidateGate({...c,...patch}).ok,false);
 for(const hour of ['07','16','17','06']){
  const x=Date.parse('2026-11-30T'+hour+':00:00Z');
  assert.equal(candidateGate({...c,signalClose:x,entryTime:x,h4Available:x,d1Available:x,structureAvailable:x-1,obAvailable:x-1}).ok,['07','16'].includes(hour));
 }
});
test('actual entry defines 2R, structural ATR stop and lot risk budget',()=>{
 const r=openResearchPosition(c,q,a,spec);assert.equal(r.ok,true);
 const p=r.position;assert.equal(p.stop,95);assert.equal(p.target,p.entry+2*p.initialR);
 assert.ok((p.initialR+.05)*p.contractSize*p.lots<=50+1e-8);
 assert.equal(openResearchPosition(c,q,{...a,dayPnl:-200},spec).ok,false);
 assert.equal(openResearchPosition(c,q,a,{...spec,verified:false}).ok,false);
});
test('short symmetry',()=>{
 const r=openResearchPosition({...c,side:'short',h4:'short',d1:'short'},q,a,spec);
 assert.equal(r.ok,true);assert.equal(r.position.stop,108);assert.equal(r.position.target,r.position.entry-2*r.position.initialR);
});
test('tick stop before BE; initial R immutable; MTM includes floating loss',()=>{
 const p=openResearchPosition(c,q,a,spec).position;
 assert.equal(onResearchTick(p,{at:t+1,bid:94,ask:94.2}).reason,'stop');
 const x=p.entry+1.5*p.initialR+.01;
 const be=onResearchTick(p,{at:t+1,bid:x,ask:x+.2});
 assert.equal(be.position.breakeven,true);assert.equal(be.position.initialR,p.initialR);
 assert.equal(onResearchTick(be.position,{at:t+2,bid:p.entry,ask:p.entry+.2}).reason,'stop');
 assert.ok(markResearchEquity(10000,[p],{bid:99,ask:99.2})<10000);
});
test('promotion cannot pass on missing evidence or turn on execution',()=>{
 assert.equal(promotionReview({}).eligibleForReview,false);
 const e={independent:true,provenanceVerified:true,trades:100,positiveFoldRatio:.7,profitFactor:1.3,pfLower95:1.01,pValue:.049,maxDrawdown:.1,doubleCostNet:1};
 assert.equal(promotionReview(e).eligibleForReview,true);assert.equal(promotionReview(e).executable,false);
 assert.equal(promotionReview({...e,pfLower95:1}).eligibleForReview,false);
});
test('challengers remain distinct and causal',()=>{
 assert.equal(variants.V2.discount,false);
 const m={side:'long',m15ConfirmedAt:t,m5CloseAt:t+300000,m5Open:100,m5Close:102,m5Low:99,m5High:103,obLow:99,obHigh:101,entryAt:t+300000};
 assert.equal(lowerTimeframeConfirmation(m),true);assert.equal(lowerTimeframeConfirmation({...m,m5CloseAt:t}),false);
 const f={side:'long',signalClose:t,rangeAvailableAt:t,fvgAvailableAt:t,rangeLow:95,rangeHigh:105,fvgLow:98,fvgHigh:100,obLow:97,obHigh:101,entryReference:99,fvgSide:'long',fvgActive:true};
 assert.equal(discountFvgConfirmation(f),true);assert.equal(discountFvgConfirmation({...f,fvgAvailableAt:t+1}),false);
 assert.equal(risingAdxConfirmation(23,22),true);assert.equal(risingAdxConfirmation(23,24),false);
 assert.equal(partialTargetPlan({side:'long',lots:.01,entry:100,initialR:2},.01,.01),null);
 assert.deepEqual(partialTargetPlan({side:'short',lots:.04,entry:100,initialR:2},.01,.01),{first:{lots:.02,price:96},second:{lots:.02,price:94}});
});
