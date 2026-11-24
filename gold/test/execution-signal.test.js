import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluateExecutionSignal} from '../execution-signal.js';
import {preset} from '../strategy-lifecycle.js';
const snapshot={reconciled:true,realized:0,unrealized:0,position:null,lastExit:0,externalExposure:false};
test('signals use closed candles and real broker state, never simulated fills',()=>{
 let state={};let intent=null;const now=1800000000000;
 const prices=[3640,3639,3638,3637,3636,3635,3634,3633,3632,3631,3640,3641,3642,3660,3661,3662];
 for(let i=0;i<prices.length;i++){const at=now+i*60000;const x=evaluateExecutionSignal(state,preset(),{at,bid:prices[i]-.1,ask:prices[i]+.1},snapshot,200,at);state=x.state;intent ||= x.intent;}
 assert.equal(intent?.action,'open');assert.equal(intent.riskBudget,1);assert.equal(intent.marginBudget,200);
 assert.equal(state.position,undefined);
});
test('drawdown closes only an existing broker position; unverified snapshot cannot signal',()=>{
 const at=1800000000000,tick={at,bid:3600,ask:3600.1};
 const s={...snapshot,unrealized:-10,position:{ticket:'1234',side:'long'}};
 const r=evaluateExecutionSignal({},preset(),tick,s,200,at);
 assert.equal(r.intent?.action,'close');assert.equal(r.intent.ticket,'1234');
 assert.equal(evaluateExecutionSignal({},preset(),tick,{...s,reconciled:false},200,at).intent,null);
 assert.equal(evaluateExecutionSignal({},preset(),tick,s,200,at+61000).intent,null);
});
