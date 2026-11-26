import test from 'node:test';
import assert from 'node:assert/strict';
import {REFINED_STRATEGIES,REFINEMENTS} from '../lab/refined-profile.mjs';
import {ADAPTIVE_STRATEGIES} from '../lab/optimized-profile.mjs';
import {INTRABAR_STRATEGIES} from '../lab/intrabar.mjs';
import {refinementGate,compressionRetest} from '../lab/refinement-gates.mjs';
import {adaptiveEntry} from '../lab/adaptive-engine.mjs';
import {createArena} from '../lab/arena.mjs';
const controls=[...ADAPTIVE_STRATEGIES,...INTRABAR_STRATEGIES];
test('32 unique opt-in candidates preserve control risk, session, signal and gap rules',()=>{
 assert.equal(REFINED_STRATEGIES.length,32);assert.equal(Object.keys(REFINEMENTS).length,32);
 assert.equal(new Set(REFINED_STRATEGIES.map(s=>s.id)).size,32);
 for(const s of REFINED_STRATEGIES){const b=controls.find(x=>x.id===s.id);assert.ok(b);assert.equal(b.refinement,undefined);assert.ok(s.refinement);assert.equal(s.version,5);assert.deepEqual(s.risk,b.risk);assert.deepEqual(s.params,b.params);assert.equal(s.desk,b.desk);assert.equal(s.signal,b.signal);assert.equal(s.tf,b.tf);assert.equal(s.autoEligible,false);assert.equal(s.liveEligible,false);}
 const a=createArena({ids:REFINED_STRATEGIES.map(s=>s.id),capital:100,at:Date.UTC(2026,10,20),definitions:REFINED_STRATEGIES});assert.equal(a.legs.length,32);
});
test('BO06 retest requires separate closed breakout and retest bars, rejects deep failure',()=>{
 const base=Array.from({length:6},()=>({o:100,h:101,l:99,c:100}));
 const b={o:100.9,h:102,l:100.8,c:101.8},p={o:101.1,h:101.8,l:100.9,c:101.6};
 assert.equal(compressionRetest([...base,b,p],1,1),1);
 assert.equal(compressionRetest([...base,b,p],1,-1),0);
 assert.equal(compressionRetest([...base,b,{...p,l:100.5}],1,1),0);
 assert.equal(compressionRetest([...base,b],1,1),0);
 const mirror=x=>({o:200-x.o,h:200-x.l,l:200-x.h,c:200-x.c});
 assert.equal(compressionRetest([...base,b,p].map(mirror),1,-1),-1);
});
test('trend exhaustion and cost gate are side symmetric and opt-in',()=>{
 const s=REFINED_STRATEGIES.find(s=>s.id==='TR-01'),x={p:{o:100,h:101,l:99.9,c:100.9},atr:1,prevFast:100,rsi:65};
 assert.equal(refinementGate(s,x,[],1,.2,2),null);
 assert.equal(refinementGate(s,{...x,rsi:80},[],1,.2,2),'v5_exhaustion');
 assert.equal(refinementGate(s,x,[],1,.5,2),'v5_cost');
 assert.equal(refinementGate(controls[0],x,[],1,.5,2),null);
 const y={...x,p:{o:100,h:100.1,l:99,c:99.1},rsi:35};
 assert.equal(refinementGate(s,y,[],-1,.2,2),null);
});
test('SC01 candidate uses 1.3R only on a confirmed pullback, without changing control',()=>{
 const s=REFINED_STRATEGIES.find(s=>s.id==='SC-01'),b=controls.find(s=>s.id==='SC-01');
 const bars=Array.from({length:8},()=>({o:100,h:100.4,l:99.8,c:100.1}));
 const p={o:100.1,h:100.7,l:100,c:100.6};bars[7]=p;
 const x={p,atr:1,baseATR:1,prevFast:100.1,rsi:60,regime:'trend_up'},h={regime:'trend_up'},q={bid:100.6,ask:100.65};
 const a=adaptiveEntry(s,x,bars,h,q,.15),c=adaptiveEntry(b,x,bars,h,q,.15);
 assert.equal(a.side,1);assert.equal(c.side,1);assert.ok(Math.abs(a.target/a.stop-1.3)<1e-9);assert.ok(Math.abs(c.target/c.stop-1.65)<1e-9);
 assert.equal(adaptiveEntry(s,{...x,prevFast:99},bars,h,q,.15).side,0);
});
