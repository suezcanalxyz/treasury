import test from 'node:test';import assert from 'node:assert/strict';
import {evaluatePriceOnly} from '../lab/strategy-library.mjs';
import {ADAPTIVE_STRATEGIES} from '../lab/optimized-profile.mjs';
test('full adaptive entry returns a closed-bar timestamp rather than throwing',()=>{
 const at=Date.UTC(2026,10,25,12),make=(tf)=>Array.from({length:80},(_,i)=>{const c=3500+i*.3;return {t:at-(80-i)*tf*60000,o:c-.25,h:c+.05,l:c-.5,c};});
 const bars=make(15),higher=make(60),p=bars.at(-1);p.o=p.c-.2;p.l=p.c-.25;p.c+=.4;p.h=p.c+.04;
 // Moderate RSI: alternating pullbacks while preserving higher-frame direction.
 for(let i=66;i<79;i++){if(i%3===0){const x=bars[i];x.c-=.85;x.l=Math.min(x.l,x.c-.05);}}
 const s=ADAPTIVE_STRATEGIES.find(x=>x.id==='TR-04');
 // TR-04 retains continuation; TR-01 now requires an actual reclaim.
 const signal=evaluatePriceOnly(s.id,{at,bid:p.c,ask:p.c+.03,quoteAt:at,bars,context:{costs:{slippagePerSide:0,commissionPerSide:0},adaptiveHigherBars:higher},riskState:{allowed:true}},s);
 assert.equal(signal.side,1,JSON.stringify(signal));assert.equal(signal.barAt,p.t);assert.equal(signal.signalAt,at);
});
