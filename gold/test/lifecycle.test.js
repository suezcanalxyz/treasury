import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixturePass,preset} from '../strategy-lifecycle.js';
import {renderDashboard} from '../dashboard.js';
test('technical baseline opens and closes fractional virtual positions with 200 USD',()=>{assert.equal(fixturePass(preset()),true);});
test('strategy lifecycle has persistent status tabs and demo start/stop separate from live',()=>{const html=renderDashboard({strategies:[{strategy_id:'s',revision:1,title:'Baseline',approval_evidence:'fixture'}],drafts:[{id:'d',current_revision:1,payload:{title:'Idea'}}]});assert.match(html,/Approved<\/span> · 1/);assert.match(html,/Draft<\/span> · 1/);assert.match(html,/Build<\/span> · 0/);assert.match(html,/Start demo/);assert.match(html,/id="live-session-action" hidden/);const running=renderDashboard({sessions:[{id:'test',capital_usd:200}]});assert.match(running,/Stop demo/);assert.match(running,/id="legacy-demo-controls" >?/);assert.match(running,/id="research-begin" disabled/);});
