import test from 'node:test';
import assert from 'node:assert/strict';
import {strategyBreakdown} from '../lab/history-breakdown.mjs';
test('full snapshot statistics are not replaced by truncated trade sample',()=>{
 const x=strategyBreakdown({trades:5,wins:3,grossWin:9,grossLoss:4,realized:5,decisions:{no_setup:7},maxDD:2},[{pnl:-1,openedAt:0,closedAt:1000,mfe:0,mae:-1,ounces:1,reason:'stop'}]);
 assert.equal(x.winRate,60);assert.equal(x.pf,2.25);assert.equal(x.expectancy,1);assert.equal(x.avgWin,3);assert.equal(x.avgLoss,2);assert.equal(x.sample.complete,false);assert.equal(x.sample.count,1);assert.equal(x.sample.meanDurationSec,1);
});
test('unknown statistics are not zero',()=>{
 const x=strategyBreakdown({trades:4,wins:null,grossWin:null,grossLoss:null,realized:null},[]);
 assert.equal(x.winRate,null);assert.equal(x.pf,null);assert.equal(x.expectancy,null);assert.equal(x.avgLoss,null);assert.equal(x.sample.meanMfeUsd,null);
});
test('zero PnL trades do not inflate loss sample estimates',()=>{
 const x=strategyBreakdown({trades:3,wins:1,grossWin:3,grossLoss:1,realized:2},[{pnl:3},{pnl:0},{pnl:-1}]);
 assert.equal(x.avgLoss,1);assert.equal(x.sample.complete,true);
});
