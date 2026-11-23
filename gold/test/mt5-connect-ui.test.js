import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderDashboard} from '../dashboard.js';
test('existing MT5 account is the primary dashboard connection path',()=>{
 const page=renderDashboard();
 assert.match(page,/data-mt5-path="existing" class="active"/);
 assert.match(page,/data-mt5-path="new"/);
 assert.match(page,/data-mt5-path="server"/);
 assert.match(page,/name="broker_server"/);
 assert.match(page,/name="account_login"/);
 assert.match(page,/Generate pairing request/);
 assert.match(page,/No VPS is required/);
 assert.match(page,/Real order execution is disabled/);
 assert.doesNotMatch(page,/name="password"/);
});
test('registered accounts show connection ID and challenge but never broker password',()=>{
 const page=renderDashboard({mt5Connections:[{id:'11111111-1111-4111-8111-111111111111',
  challenge_nonce:'22222222-2222-4222-8222-222222222222',
  broker_server:'Demo-Broker',account_login:'12345678',
  status:'awaiting_bridge',environment:'demo',challenge_expires_at:new Date().toISOString()}]});
 assert.match(page,/Connection ID/);
 assert.match(page,/One-time pairing challenge/);
 assert.match(page,/Pairing pending/);
 assert.match(page,/awaiting_bridge/);
});
