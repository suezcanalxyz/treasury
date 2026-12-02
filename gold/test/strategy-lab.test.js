import test from 'node:test';
import assert from 'node:assert/strict';
import {validateStrategyDraft,validateAiReview,transitionStrategy,buildLocalAiJob} from '../strategy-lab.js';
const demo={title:'London breakout',description:'Investigate a breakout of the observed Asian session range',timeframe:'M5',direction:'both',riskPct:'0.5'};
test('draft captures trader idea and keeps it unimplemented',()=>{
 const d=validateStrategyDraft(demo);assert.equal(d.status,'drafted');assert.equal(d.market,'XAUUSD');assert.equal(d.riskPct,0.5);
});
test('draft rejects missing or unsafe numeric inputs',()=>{
 assert.throws(()=>validateStrategyDraft({...demo,description:''}),RangeError);
 assert.throws(()=>validateStrategyDraft({...demo,riskPct:45}),RangeError);
 assert.throws(()=>validateStrategyDraft({...demo,timeframe:'M0'}),RangeError);
});
test('AI output cannot self-promote a strategy',()=>{
 const r=validateAiReview({summary:'The range is undefined',questions:['What hours define Asia?'],executableRules:[],uncertainties:['Missing stop loss']});
 assert.equal(r.status,'drafted');assert.equal(r.requiresHumanReview,true);
 assert.throws(()=>validateAiReview({summary:'Buy now',questions:'none',executableRules:[]}),RangeError);
});
test('developed requires owner, verified code commit and test evidence',()=>{
 const implementation={commitSha:'a'.repeat(40),verified:true,testEvidence:'Unit and paper replay checks passed'};
 assert.throws(()=>transitionStrategy({currentStatus:'drafted',nextStatus:'developed',actorRole:'editor',implementation}),RangeError);
 assert.throws(()=>transitionStrategy({currentStatus:'drafted',nextStatus:'developed',actorRole:'owner',implementation:{...implementation,verified:false}}),RangeError);
 assert.equal(transitionStrategy({currentStatus:'drafted',nextStatus:'developed',actorRole:'owner',implementation}).status,'developed');
});
test('local AI job is pending and never contains executable directives',()=>{
 const draft=validateStrategyDraft(demo);
 const job=buildLocalAiJob({draft,revision:1,teamId:'11111111-1111-1111-1111-111111111111',strategyId:'22222222-2222-2222-2222-222222222222'});
 assert.equal(job.status,'pending_local');assert.equal(job.input.market,'XAUUSD');assert.equal(job.input.description,demo.description);
});
