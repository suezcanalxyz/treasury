import test from 'node:test';import assert from 'node:assert/strict';import {renderConnectionPanel} from '../connection-panel.js';import {renderDashboard} from '../dashboard.js';import {renderAccountDashboard} from '../account-dashboard.js';
test('shared panel presents native connect and real first time download',()=>{const h=renderConnectionPanel();assert.match(h,/href="treasury:\/\/reconnect"/);assert.match(h,/data-text>Reconnect<\/strong>/);assert.match(h,/data-text>First time<\/span>/);assert.match(h,/releases\/download\/launcher-v0\.7\.3\/TreasuryLauncher-v0\.7\.3\.exe"/);assert.match(h,/Unsigned pilot/);assert.doesNotMatch(h,/Copy prompt|PowerShell/);});
test('Account is the single setup and pairing surface',()=>{
 const dashboard=renderDashboard({});
 assert.doesNotMatch(dashboard,/wallet-flow|id="device-pair"/);
 const account=renderAccountDashboard({nickname:'test'});
 assert.match(account,/class="wallet-flow"><div class="treasury-connection-panel"/);
 assert.match(account,/id="device-pair"/);
});
