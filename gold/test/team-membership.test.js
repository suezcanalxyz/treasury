import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeEmail,enrollInvitedMember,manageMembership} from '../team-membership.js';
test('only verified identity can consume a matching unexpired invitation',async()=>{
 const calls=[];const db={query:async(q,p)=>{calls.push([q,p]);return {rows:[{enabled:true}]};}};
 assert.equal(await enrollInvitedMember(db,{email_verified:false,email:'user@example.org',sub:'subject'}),false);
 assert.equal(calls.length,0);
 assert.equal(await enrollInvitedMember(db,{email_verified:true,email:'User@example.org',sub:'subject'}),true);
 assert.deepEqual(calls[0][1],['subject','user@example.org']);
 assert.match(calls[0][0],/expires_at>now/);assert.match(calls[0][0],/NOT EXISTS/);
 assert.throws(()=>normalizeEmail('bad'));
});
test('invites never automatically reset a disabled member',async()=>{
 const calls=[];const db={query:async(q,p)=>{calls.push([q,p]);return {rows:[]};}};
 await manageMembership(db,'admin','invite','USER@example.org');
 assert.match(calls[0][0],/redeemed_at IS NULL/);
 await assert.rejects(()=>manageMembership(db,'a'.repeat(36),'disable','a'.repeat(36)));
});
