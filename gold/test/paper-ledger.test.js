import {test} from 'node:test';
import assert from 'node:assert/strict';
import {closePaper,portfolioState,appendTrade,stopSession} from '../paper-ledger.js';
const position={side:'long',ounces:.05,entry:3600,openedAt:1000};
const settings={maxSlippageUsd:.1};
test('manual stop closes exposure at actual bid with slippage, never a fabricated price',()=>{
 const prior={position,realized:0,tradeCount:0,trades:[]};
 assert.throws(()=>closePaper(prior,settings,200,null));
 const result=closePaper(prior,settings,200,{at:2000,bid:3605,ask:3605.2});
 assert.equal(result.position,null);assert.equal(result.tradeCount,1);
 assert.ok(Math.abs(result.realized-.245)<1e-9);assert.equal(result.trades[0].reason,'manual_stop');
 assert.equal(prior.position,position);
});
test('pending stop waits when feed offline and open exposure exists',async()=>{
 const calls=[];const db={query:async(q,p)=>{calls.push([q,p]);return {rows:[{paper_state:{position}}]};}};
 assert.equal(await stopSession(db,{id:'session',capital_usd:200,mode:'manual'},null),false);
 assert.equal(calls.length,1);
});
test('ledger idempotency key and trade revision belong to the same session',async()=>{
 const calls=[];const db={query:async(q,p)=>{calls.push([q,p]);return {rows:[]};}};
 const t={...position,closedAt:2000,pnl:1,exit:3620};
 await appendTrade(db,{id:'s'},{id:'l',strategy_id:'a',revision:2},t);
 await appendTrade(db,{id:'s'},{id:'l',strategy_id:'a',revision:2},t);
 assert.equal(calls[0][1][0],calls[1][1][0]);
 assert.match(calls[0][0],/ON CONFLICT DO NOTHING/);
 assert.equal(calls[0][1][1],'s');
 assert.equal(JSON.parse(calls[0][1][6]).revision,2);
});
test('portfolio aggregates independent legs and unused cash',()=>{
 const state=portfolioState({capital_usd:200,mode:'manual'},[{allocated_usd:100,strategy_id:'a',revision:2,paper_state:{equity:101,realized:1,tradeCount:1,lastTick:5000,trades:[]}}]);
 assert.equal(state.equity,201);assert.equal(state.lastTick,5000);
});
