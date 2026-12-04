import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluateWajdi} from '../lab/wajdi-rule-kernel.mjs';
const base={side:'long',htfBiasConfirmed:true,poiConfirmed:true,sweepConfirmed:true,rejectionConfirmed:true,chochConfirmed:true,sameBreakFvg:true,session:'London',tradesToday:0,sessionUsed:false,firstTradeWon:false,newsBlocked:false,targetAlreadyReached:false,openPosition:false,entry:2000,stop:1995,target:2015,equity:10000};
test('eligible research signal, 1% risk, 2R break-even',()=>{const r=evaluateWajdi(base);assert.equal(r.eligible,true);assert.equal(r.riskBudget,100);assert.equal(r.rr,3);assert.equal(r.breakEvenTrigger,2010);assert.equal(r.executionEnabled,false)});
for(const [key,value] of Object.entries({chochConfirmed:false,sameBreakFvg:false,sessionUsed:true,firstTradeWon:true,tradesToday:2,newsBlocked:true,targetAlreadyReached:true,openPosition:true,target:2005,stop:2001})) test('reject '+key,()=>assert.equal(evaluateWajdi({...base,[key]:value}).eligible,false));
test('short arithmetic only, not validated bearish detection',()=>{const r=evaluateWajdi({...base,side:'short',stop:2005,target:1985});assert.equal(r.rr,3);assert.equal(r.breakEvenTrigger,1990)});
