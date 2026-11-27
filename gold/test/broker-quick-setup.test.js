import test from 'node:test';
import assert from 'node:assert/strict';
import {renderDashboard} from '../dashboard.js';
import {renderAccountDashboard} from '../account-dashboard.js';
test('session sidebar owns the Demo and Live controls, Account owns workstation setup',()=>{
 const desk=renderDashboard();
 const sidebar=desk.slice(desk.indexOf('<aside class="sidebar right">'),desk.indexOf('</main>'));
 assert.match(sidebar,/data-account-mode="demo"/);
 assert.match(sidebar,/data-account-mode="live"/);
 assert.match(sidebar,/id="wallet-select"/);
 assert.match(sidebar,/account=1#connection/);
 assert.doesNotMatch(desk,/broker-quick-setup|treasury:\/\/reconnect/);
 const account=renderAccountDashboard({});
 assert.match(account,/id="account-connect-controls"/);
 assert.match(account,/href="treasury:\/\/reconnect"/);
});
