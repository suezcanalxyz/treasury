import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('default arena endpoint selects active sessions only; explicit history retained',()=>{
 const s=read('../api/gold/arena.js');
 assert.match(s,/SELECT \* FROM treasury\.gold_arena WHERE author_subject=\$1 AND stopped_at IS NULL ORDER BY started_at DESC LIMIT 1/);
 assert.match(s,/view'\)==='history_detail'/);
 assert.match(s,/b\.action==='inspect'/);
});
test('active monitor rejects stopped snapshots and invalidates stale polls',()=>{
 const s=read('../public/treasury-library.js');
 assert.match(s,/arena=r\.arena&&!r\.arena\.stoppedAt\?r\.arena:null/);
 assert.match(s,/const epoch=sessionEpoch/);
 assert.match(s,/epoch!==sessionEpoch/);
 assert.match(s,/arena=null;viewing=null;resetPreparation\(\)/);
 assert.match(s,/status\('research-top-pnl',signedMoney\(0\)\)/);
});
test('single installer definition and demo copy button use same callback',()=>{
 const ui=read('dashboard.js'),s=read('../public/treasury-workspace.js');
 assert.match(ui,/id="demo-copy-install-command"/);
 assert.match(ui,/id="demo-copy-install-status"/);
 assert.match(s,/\['copy-install-command','demo-copy-install-command'\]/);
 assert.equal((s.match(/const installerCommand = /g)||[]).length,1);
 assert.match(s,/if\(s\?\.connectionId!==walletSelect\?\.value\|\|!s\?\.running\)s=null/);
});
