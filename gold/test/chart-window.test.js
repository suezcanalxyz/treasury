import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chartWindow} from '../../public/treasury-chart-window.js';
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
