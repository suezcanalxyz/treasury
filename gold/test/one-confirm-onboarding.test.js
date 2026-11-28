import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderDashboard} from '../dashboard.js';

const read=path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');

test('first-time access opens its own dialog and Start goes straight to reconnect',()=>{
 assert.match(renderDashboard({}), /id="first-time-access"/);
 assert.match(renderDashboard({}), /href="treasury:\/\/reconnect" data-text>Start Treasury/);
});

test('guided setup starts automatically after the approved plan',()=>{
 const setup=read('public/treasury-setup-center.ps1');
 assert.doesNotMatch(setup,/READY TO CONNECT|Authorize reconnect/);
 assert.match(setup,/Complete-ApprovedPlan/);
});

test('managed research checks the model without requesting READY and preserves per-question consent',()=>{
 const agent=read('public/treasury-research-agent-v0.7.ps1');
 assert.doesNotMatch(agent,/type READY/i);
 assert.match(agent,/Invoke-LocalReview @\{question='Explain the synthetic spread/);
 assert.match(agent,/Type LOCAL to approve this analysis/);
});
test('reconnect offers verified upgrade and start in the same approval',()=>{
 const launcher=read('launcher/TreasuryLauncher.cs');
 assert.match(launcher,/Text = "Update and start"/);
 assert.match(launcher,/Text = "Start installed version"/);
 assert.match(launcher,/if \(!ApproveReconnect\(marketOnly, out updateStaged\)\)/);
 assert.match(launcher,/if \(updateStaged\) return 0;\s+approved = true;/);
 assert.match(launcher,/if \(!MatchesAsset\(bytes, asset\)\)/);
 assert.match(launcher,/bool approved = applyingUpdate;/);
});
test('authenticated chat runs directly while manual exports retain the local prompt',()=>{
 const agent=read('public/treasury-research-agent-v0.11.ps1');
 assert.match(agent,/\$j\.kind -cin @\('chat','hourly'\)/);
 assert.doesNotMatch(agent,/Type LOCAL to approve this analysis/);
 assert.match(agent,/Review the snapshot first\. Type LOCAL to analyze/);
 assert.match(read('gold/dashboard.js'),/Send runs this question on the paired local agent/);
});
