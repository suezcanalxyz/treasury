import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {SESSION_IDLE,SESSION_ABSOLUTE,createRememberedSession,verifyRememberedSession,renewRememberedSession,revokeRememberedSession} from '../browser-session.js';
test('remembered member session stores only a digest, not its credential',async()=>{
 const calls=[];const db={query:async(q,p)=>{calls.push([q,p]);return {rows:[]};}};
 const token=await createRememberedSession(db,'admin');
 assert.match(token,/^[A-Za-z0-9_-]{43}$/);
 assert.equal(calls[0][1][0],createHash('sha256').update(token).digest('hex'));
 assert.equal(calls[0][1][1],'admin');assert.equal(SESSION_IDLE,2592000);assert.equal(SESSION_ABSOLUTE,7776000);
 assert.match(calls[0][0],/interval '90 days'/);
});
test('remembered sessions require owner, valid token, unrevoked and unexpired record',async()=>{
 const calls=[];const db={query:async(q,p)=>{calls.push([q,p]);return {rows:[]};}};
 assert.equal(await verifyRememberedSession(db,'admin','bad'),null);assert.equal(calls.length,0);
 const token='a'.repeat(43);assert.equal(await verifyRememberedSession(db,'admin',token),null);
 assert.match(calls[0][0],/subject=\$2 AND revoked_at IS NULL AND expires_at>now/);
 await renewRememberedSession(db,'admin',token);assert.match(calls[1][0],/LEAST\(absolute_expires_at/);assert.match(calls[1][0],/revoked_at IS NULL/);
 await revokeRememberedSession(db,'admin',token);assert.match(calls[2][0],/SET revoked_at=now/);
});
test('remember option is available after authorized OIDC login; admin elevation stays separate',()=>{
 const auth=readFileSync(new URL('../auth.js',import.meta.url),'utf8');
 assert.match(auth,/const remembered=pending.remember===true;/);
 assert.match(auth,/subject!==adminSubject&&!await hasWorkspaceMembership\(db,subject\)/);
 assert.match(auth,/searchParams.get\('remember'\)!=='0'/);
 assert.match(auth,/validatedAdminRequests.has\(req\)/);
 assert.match(auth,/await verifyRememberedSession/);
 assert.match(auth,/await revokeRememberedSession/);
});
