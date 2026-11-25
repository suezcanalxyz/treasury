import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaHistoryRow,classicHistoryRow,historyTotals,historyStrategyTotals} from '../lab/demo-history.mjs';
test('arena keeps realized and frozen marks separate',()=>{
 const r=arenaHistoryRow({id:'a',started_at:'2026-11-25',stopped_at:'2026-11-26',state:{capital:100,mode:'paper_optimized',legs:[{id:'SC-01',definition:{id:'SC-01',version:4,family:'SC'},equity:98,realized:-1,trades:3,wins:1,grossWin:1,grossLoss:2,position:{side:1},maxDD:2}]}});
 assert.equal(r.allocated,100);assert.equal(r.realized,-1);assert.equal(r.marked,-2);assert.equal(r.unrealized,-1);assert.equal(r.open,1);assert.equal(r.legs[0].version,4);
});
test('classic uses parent PnL once and fixture excluded from normal totals',()=>{
 const r=classicHistoryRow({id:'b',market_source:'live_quote',capital_usd:100,paper_state:{equity:102,realized:2,tradeCount:1,trades:[{pnl:2}]}},[]);
 const fixture={...r,id:'c',source:'synthetic_fixture',marked:999,realized:999};
 const total=historyTotals([r,fixture]);assert.equal(total.sessions,1);assert.equal(total.marked,2);assert.equal(total.realized,2);assert.equal(total.trades,1);
});
test('missing realized or mark is not silently treated as zero',()=>{
 const r=classicHistoryRow({id:'b',market_source:'live_quote',capital_usd:100,paper_state:{tradeCount:2}},[]);
 assert.equal(r.marked,null);assert.equal(r.realized,null);assert.equal(historyTotals([r]).missing,1);
});
test('versions are not pooled and incomplete legacy trade samples do not invent PF',()=>{
 const r=classicHistoryRow({id:'b',market_source:'live_quote',capital_usd:100,paper_state:{equity:102,realized:2,tradeCount:2,trades:[{pnl:2}]}},[{strategy_id:'X',revision:1,allocated_usd:100,paper_state:{equity:102,realized:2,tradeCount:2,trades:[{pnl:2}]}}]);
 assert.equal(r.wins,null);assert.equal(r.legs[0].grossWin,null);
 const rows=historyStrategyTotals([r,{...r,id:'d',legs:[{...r.legs[0],version:2}]}]);assert.equal(rows.length,2);assert.equal(rows[0].pf,null);
});