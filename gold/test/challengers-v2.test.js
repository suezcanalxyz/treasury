import test from 'node:test';
import assert from 'node:assert/strict';
import {CHALLENGERS,paperRiskBudget} from '../lab/challengers-v2.mjs';
import {STRATEGIES} from '../lab/strategy-library.mjs';
test('all 29 challengers are isolated and paper only',()=>{assert.equal(CHALLENGERS.length,29);for(const s of CHALLENGERS){assert.equal(s.version,2);assert.equal(s.risk.riskPct,1);assert.equal(s.liveEligible,false);assert.equal(s.autoEligible,false);assert.notEqual(s.risk,STRATEGIES.find(x=>x.id===s.id).risk);}});
test('risk budget respects remaining capacity',()=>{assert.equal(paperRiskBudget(100,10),1);assert.equal(paperRiskBudget(100,.3),.3);assert.equal(paperRiskBudget(100,0),0);assert.equal(paperRiskBudget(NaN,10),0);});
