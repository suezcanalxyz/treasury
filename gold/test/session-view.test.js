import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadSession} from '../session-view.js';
import {renderDashboard} from '../dashboard.js';
test('session snapshot is owner-scoped and reports actual allocated equity and trades',async()=>{const q=[];const db={query:async(sql,args)=>{q.push([sql,args]);return {rows:q.length===1?[{id:'session',capital_usd:'200',paper_state:{equity:198,realized:-1,tradeCount:1,positions:[{strategy_id:'s',side:'long',ounces:.01}],trades:[{strategy_id:'s',pnl:-1}]}}]:[{strategy_id:'s',title:'Baseline'}]}}};const session=await loadSession(db,'owner');assert.deepEqual(q[0][1],['owner']);assert.match(q[0][0],/author_subject=\$1/);assert.equal(session.capital,200);assert.equal(session.pnl,-2);assert.equal(session.positions[0].title,'Baseline');assert.equal(session.trades[0].pnl,-1);});
test('running dashboard shows allocated fund and PnL and open and closed trades',()=>{const page=renderDashboard({sessions:[{id:'s',capital_usd:200,paper_state:{equity:202}}]});assert.match(page,/id="session-top-pnl">\$2.00/);assert.match(page,/id="research-equity">\$202\.00 \/ \$200\.00/);assert.match(page,/id="research-open-tab"/);assert.match(page,/id="research-closed-tab"/);});

test('gold price belongs above chart, PnL remains in the top bar and default allocation is 100 USD',()=>{const page=renderDashboard({});assert.match(page,/<strong id="gold-chart-price">/);assert.doesNotMatch(page,/id="chart-session-pnl"/);assert.match(page,/id="research-capital" type="number" min="100" max="10000" step=".01" value="100"/);});
