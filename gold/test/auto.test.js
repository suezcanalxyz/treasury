import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectAutoStrategy, resetForSwitch } from '../auto.js';

const time=Date.parse('2026-11-23T12:30:00.000Z');
const ticks=Array.from({length:30},(_,i)=>({at:time-(29-i)*10_000,mid:4200+i*0.02}));
const s=(id,{start='00:00',end='23:59',spread=0.5,risk=0.5,stop=6}={})=>({
  strategy_id:id, revision:1, settings:{riskPct:risk,maxSpreadUsd:spread,stopUsd:stop,
    rules:{entryCondition:'ma_crossover',tradeWindowStart:start,tradeWindowEnd:end,stopMode:'usd',stopValue:stop}},
});

test('auto refuses to select a strategy without real current observations',()=>{
 assert.equal(selectAutoStrategy([s('a')],{},time).strategy,null);
 assert.equal(selectAutoStrategy([s('a')],{bid:4200,ask:4200.2,tickAt:time,ticks:ticks.slice(0,4)},time).strategy,null);
});
test('eligible strategies are selected by deterministic, explainable market criteria',()=>{
 const result=selectAutoStrategy([s('a'),s('b',{spread:0.1}),s('c',{start:'16:00',end:'18:00'})],
  {bid:4200,ask:4200.2,tickAt:time,ticks},time);
 assert.equal(result.strategy.strategy_id,'a');
 assert.equal(result.candidates.length,1);
 assert.match(result.reason,/spread/);
});
test('auto never interprets ineligible or observe-only strategies as active',()=>{
 const a=s('a');a.settings.rules.entryCondition='observe_only';
 const result=selectAutoStrategy([a],{bid:4200,ask:4200.2,tickAt:time,ticks},time);
 assert.equal(result.strategy,null);
});
test('reset preserves realized gains and original trade attribution during rotation',()=>{
 const previous={realized:35,peak:10050,tradeCount:1,closes:[1,2],lastTick:time,
  trades:[{pnl:35,closedAt:time}]};
 const next=resetForSwitch(previous,10000,'original');
 assert.deepEqual(next.closes,[]);
 assert.equal(next.realized,35);
 assert.equal(next.trades[0].strategy_id,'original');
 assert.throws(()=>resetForSwitch({position:{side:'long'}},10000,'original'),/open paper position/);
});
