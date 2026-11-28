import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chartWindow,closingSnapshot} from '../../public/treasury-chart-window.js';
import {renderDashboard} from '../dashboard.js';
test('short observation history expands across the chart without filling nonexistent candles',()=>{
 const bars=[{t:600000},{t:660000},{t:720000}];
 assert.deepEqual(chartWindow(bars,60,60000),{start:480000,end:720000,span:300000,count:3});
 assert.equal(bars.length,3);
});
test('long history preserves requested time span and visible gaps',()=>{
 const bars=[{t:0},{t:900000},{t:3540000}];
 assert.deepEqual(chartWindow(bars,60,60000),{start:0,end:3540000,span:3600000,count:3});
 assert.equal(chartWindow([],5,5000).count,0);
});
test('dashboard defaults to fifteen minutes and displays actual coverage',()=>{
 const page=renderDashboard({});
 assert.match(page,/data-timeframe="15" class="active"/);
 assert.match(page,/id="gold-chart-coverage"/);
 assert.match(page,/type="module" src="\/treasury-dashboard.js"/);
});

test('30 and 93 day archive windows keep distinct scales with the same observations',()=>{
 const hour=3600000, bars=[{t:100*24*hour},{t:110*24*hour}];
 assert.equal(chartWindow(bars,43200,hour,true).span,30*24*hour);
 assert.equal(chartWindow(bars,133920,hour,true).span,93*24*hour);
 assert.equal(bars.length,2);
});
test('the final broker snapshot only moves forward on a newer verified observation',()=>{
 const tick={tickAt:'2026-11-27T21:44:59Z',bid:4100,ask:4102};
 const last=closingSnapshot(null,tick,[]);
 assert.equal(last.price,4101);
 assert.deepEqual(closingSnapshot(last,null,[],{at:last.at-1000,price:4075,kind:'candle'}),last);
 const newClose={at:last.at+1000,price:4098,kind:'candle'};
 assert.deepEqual(closingSnapshot(last,tick,[],newClose),newClose);
});
