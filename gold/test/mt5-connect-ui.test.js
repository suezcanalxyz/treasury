import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderDashboard} from '../dashboard.js';
import {token,isToken,digest,accountIdentity} from '../device-pairing.js';
import device from '../../api/gold/device.js';
test('pair once UI avoids broker passwords and displays revocable devices',()=>{const page=renderDashboard({devices:[{id:'11111111-1111-4111-8111-111111111111',paired_at:new Date()}]});assert.match(page,/Pair device/);assert.match(page,/Revoke device/);assert.doesNotMatch(page,/One-time pairing challenge|name="password"/);assert.match(page,/Real order execution is disabled/);});
test('registered accounts persist without exposing pairing challenges',()=>{const page=renderDashboard({mt5Connections:[{id:'abc',status:'verified_readonly',environment:'demo',broker_server:'Demo-Broker',account_login:'12345678',challenge_nonce:'SECRET_NONCE'}]});assert.match(page,/Linked/);assert.doesNotMatch(page,/SECRET_NONCE/);});
test('device token and account validation distinguish real and demo',()=>{const a=token(),b=token();assert.ok(isToken(a));assert.notEqual(a,b);assert.notEqual(a,digest(a));assert.equal(digest(a).length,64);assert.equal(accountIdentity({login:'1234',server:'Demo-Broker',tradeMode:0}).environment,'demo');assert.equal(accountIdentity({login:'1234',server:'Live-Broker',tradeMode:2}).environment,'live');assert.throws(()=>accountIdentity({login:'1234',server:'Demo-Broker',tradeMode:1}));});
test('unauthenticated device enrollment is rejected before database query',async()=>{const res={setHeader(){},end(){}};await device({method:'POST',headers:{origin:'https://treasury.suezcanal.xyz'},body:{action:'create'}},res);assert.equal(res.statusCode,403);});
