import test from 'node:test';
import assert from 'node:assert/strict';
import {renderDashboard} from '../dashboard.js';
import {renderAccountDashboard} from '../account-dashboard.js';

test('the account menu opens the registered launcher and offers new device setup',()=>{
 const page=renderDashboard({});
 assert.match(page,/id="menu-connect-local" href="treasury:\/\/reconnect"/);
 assert.match(page,/launcher-v0\.7\.11\/TreasuryLauncher-v0\.7\.11\.exe/);
 assert.match(page,/id="menu-ai-state"/);
});

test('Account shows version and pairing controls without duplicating Reconnect',()=>{
 const page=renderAccountDashboard({});
 assert.match(page,/id="account-launcher-version"/);
 assert.match(page,/id="account-launcher-upgrade"[^>]* hidden/);
 assert.match(page,/id="device-pair"/);
 assert.doesNotMatch(page,/treasury:\/\/reconnect/);
});
