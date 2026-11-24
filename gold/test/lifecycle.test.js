import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixturePass,preset} from '../strategy-lifecycle.js';
import {renderDashboard} from '../dashboard.js';
test('technical baseline opens and closes fractional virtual positions with 200 USD',()=>{assert.equal(fixturePass(preset()),true);});
test('one demo lifecycle and a single manual strategy panel',()=>{const html=renderDashboard({});assert.match(html,/id="observation-form"/);assert.match(html,/id="library-review-form"/);assert.match(html,/id="research-begin" disabled/);assert.match(html,/data-account-mode="live"/);assert.equal((html.match(/>Start demo</g)||[]).length,1);assert.doesNotMatch(html,/id="portfolio-start-form"/);const running=renderDashboard({sessions:[{id:'test',capital_usd:200}]});assert.match(running,/data-session-running="yes"/);assert.equal((running.match(/>Stop demo</g)||[]).length,1);});
