import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderDashboard} from '../dashboard.js';
import {loadWallets} from '../wallet-view.js';
import device from '../../api/gold/device.js';
test('wallet onboarding has one dialog with local launch, installer, pairing and separate paper confirmation',()=>{const html=renderDashboard();assert.match(html,/dialog id="mt5-connect"/);assert.doesNotMatch(html,/dialog id="wallet-wizard"/);assert.match(html,/id="device-pair"/);assert.match(html,/id="wallet-launch-status"/);assert.match(html,/\/treasury-connect-v3\.2\.ps1/);assert.match(html,/dialog id="paper-test-dialog"/);assert.match(html,/No orders are sent to MetaTrader/);assert.match(html,/disabled>Start MT5 bot/);});
test('wallet reads remain owner scoped and fail closed for revoked devices',async()=>{let query,params;const rows=await loadWallets({query:async(q,p)=>{query=q;params=p;return {rows:[]}}},'owner');assert.deepEqual(rows,[]);assert.deepEqual(params,['owner']);assert.match(query,/c.author_subject=\$1/);assert.match(query,/d.revoked_at IS NULL/);assert.match(query,/45 seconds/);});
test('wallet read requires authentication',async()=>{const res={setHeader(){},end(){}};await device({method:'GET',headers:{}},res);assert.equal(res.statusCode,401);});
