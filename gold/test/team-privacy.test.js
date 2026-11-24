import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {manageMembership} from '../team-membership.js';
import {verifyRememberedSession} from '../browser-session.js';
import {loadWallets} from '../wallet-view.js';
import {loadTradeHistory} from '../session-view.js';
test('disabling a member revokes remembered sessions in the same SQL statement',async()=>{
 const calls=[];const db={query:async(...args)=>{calls.push(args);return {rows:[]};}};
 const member='12345678-1234-4234-8234-123456789abc';
 await manageMembership(db,'admin','disable',member);
 assert.match(calls[0][0],/UPDATE treasury.workspace_member/);
 assert.match(calls[0][0],/UPDATE treasury.browser_session SET revoked_at/);
 assert.match(calls[0][0],/AND NOT \$2/);
 assert.deepEqual(calls[0][1],[member,false]);
});
test('browser token, wallet and trade history all carry the authenticated subject',async()=>{
 const calls=[];const db={query:async(...args)=>{calls.push(args);return {rows:[]};}};
 await verifyRememberedSession(db,'owner-a','a'.repeat(43));
 await loadWallets(db,'owner-a');
 await loadTradeHistory(db,'owner-a','12345678-1234-4234-8234-123456789abc');
 assert.equal(calls[0][1][1],'owner-a');assert.match(calls[0][0],/subject=\$2/);
 assert.deepEqual(calls[1][1],['owner-a']);assert.match(calls[1][0],/c.author_subject=\$1/);
 assert.equal(calls[2][1][0],'owner-a');assert.match(calls[2][0],/d.author_subject=\$1 AND d.connection_id=\$2/);
});
test('operator feed health requires verified admin request and masks broker identifier',()=>{
 const code=readFileSync(new URL('../../api/gold/feed-health.js',import.meta.url),'utf8');
 assert.match(code,/!await workspaceSubjectForRequest\(req,res\)\|\|!adminSubjectForRequest\(req\)/);
 assert.match(code,/right\(account_login,4\) AS account_suffix/);
});