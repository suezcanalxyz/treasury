import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderDashboard} from '../dashboard.js';
test('wallet settings live in a dialog outside the trading sidebar',()=>{
 const page=renderDashboard({});
 assert.match(page,/id="wallet-connect" type="button" aria-haspopup="dialog" aria-controls="mt5-connect"/);
 assert.match(page,/<dialog id="mt5-connect"/);
 assert.ok(page.indexOf('<dialog id="mt5-connect"')>page.indexOf('</main>'));
 assert.match(page,/id="device-pair"/);
 assert.match(page,/href="treasury:\/\/reconnect"/);assert.match(page,/Download Treasury Launcher/);assert.doesNotMatch(page,/id="wallet-reconnect"/);
});
test('one active session has one start and one stop control, classic session is retained',()=>{
 const page=renderDashboard({sessions:[{id:'s',capital_usd:125,mode:'manual',paper_state:{equity:124}}]});
 assert.equal((page.match(/>Start demo</g)||[]).length,1);assert.equal((page.match(/>Stop demo</g)||[]).length,1);
 assert.doesNotMatch(page,/id="portfolio-start-form"/);assert.match(page,/data-session-running="yes"/);
 assert.match(page,/id="research-equity">\$124\.00 \/ \$125\.00/);
});
