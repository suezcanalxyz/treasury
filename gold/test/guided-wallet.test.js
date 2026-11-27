import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderDashboard} from '../dashboard.js';
import {loadWallets} from '../wallet-view.js';
import device from '../../api/gold/device.js';
test('the session desk links to Account and keeps the single demo action',()=>{
 const html=renderDashboard();
 assert.match(html,/account=1#connection/);
 assert.doesNotMatch(html,/dialog id="mt5-connect"|id="device-pair"/);
 assert.match(html,/id="research-begin" disabled/);
});
test('wallet reads remain owner scoped and fail closed for revoked devices',async()=>{let query,params;const rows=await loadWallets({query:async(q,p)=>{query=q;params=p;return {rows:[]}}},'owner');assert.deepEqual(rows,[]);assert.deepEqual(params,['owner']);assert.match(query,/c.author_subject=\$1/);assert.match(query,/d.revoked_at IS NULL/);assert.match(query,/45 seconds/);});
test('wallet read requires authentication',async()=>{const res={setHeader(){},end(){}};await device({method:'GET',headers:{}},res);assert.equal(res.statusCode,401);});
