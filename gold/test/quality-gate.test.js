import test from 'node:test';import assert from 'node:assert/strict';
import {qualityEvidence,observeOutcome} from '../lab/market-learning.mjs';
const f={regime:'range',side:1,costBand:'low'};
test('quality screen needs positive training evidence and never borrows opposite side',()=>{
 const m={};for(let i=0;i<19;i++)observeOutcome(m,f,1);
 assert.equal(qualityEvidence(m,f).allowed,false);
 observeOutcome(m,f,1);assert.equal(qualityEvidence(m,f).allowed,true);
 assert.equal(qualityEvidence(m,{...f,side:-1}).allowed,false);
 assert.equal(qualityEvidence(m,{...f,regime:'trend_up'}).allowed,false);
 const bad={};for(let i=0;i<50;i++)observeOutcome(bad,f,-1);
 assert.equal(qualityEvidence(bad,f).allowed,false);
});
test('frozen training snapshot is unaffected by future shadow outcomes',()=>{
 const m={};for(let i=0;i<30;i++)observeOutcome(m,f,1);
 const frozen=structuredClone(m);
 for(let i=0;i<100;i++)observeOutcome(m,f,-1);
 assert.equal(qualityEvidence(frozen,f).allowed,true);assert.equal(qualityEvidence(m,f).allowed,false);
});
