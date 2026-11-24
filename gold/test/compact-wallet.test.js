import test from 'node:test';
import assert from 'node:assert/strict';
import {renderDashboard} from '../dashboard.js';
import {renderPortfolio} from '../workspace.js';
test('compact dashboard uses Suez asset, account selector, and no left sidebar',()=>{const html=renderDashboard({mt5Connections:[{id:'test-account',environment:'demo',status:'verified_readonly',account_login:'123456789',broker_server:'MetaQuotes-Demo',challenge_expires_at:'2026-11-24T00:00:00Z'}]});assert.match(html,/src="\/suez-logo.png"/);assert.doesNotMatch(html,/class="sidebar left"/);assert.match(html,/id="wallet-select"/);assert.match(html,/data-account-mode="live"/);assert.match(html,/DEMO · MetaQuotes-Demo · 6789/);assert.match(html,/id="research-begin" disabled/);});
test('paper session supports explicit 100 or 200 USD allocation, distinct from broker',()=>{const html=renderPortfolio({strategies:[{strategy_id:'x',revision:1,title:'Test'}]});assert.match(html,/name="capital" value="200" min="100"/);assert.match(html,/PAPER SESSION · NO BROKER ORDERS/);});
