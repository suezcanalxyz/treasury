import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadTeamAuthors} from '../team-authors.js';
import {enrollInvitedMember} from '../team-membership.js';
import {renderDashboard} from '../dashboard.js';
test('dashboard failure never substitutes the legacy Republic account',()=>{
 const page=renderDashboard({error:'DB-UNKNOWN'});
 assert.doesNotMatch(page,/<strong>republic<\/strong>/i);
 assert.match(page,/<strong>Member<\/strong>/);
 const source=readFileSync(new URL('../studio.js',import.meta.url),'utf8');
 assert.doesNotMatch(source,/nickname:team\?/);
 assert.match(source,/if\(!subject\)throw/);
 assert.match(source,/loadTeamAuthors\(db\)\)\(subject\)/);
});
test('invite enrollment provisions a profile for the verified member in the same statement',async()=>{
 let statement,values;
 const db={query:async(s,v)=>{statement=s;values=v;return {rows:[{enabled:true}]};}};
 assert.equal(await enrollInvitedMember(db,{email_verified:true,email:'new@example.org',sub:'new-subject'}),true);
 assert.deepEqual(values,['new-subject','new@example.org']);
 assert.match(statement,/INSERT INTO treasury.treasury_user_profile\(author_subject,nickname\)/);
 assert.match(statement,/FROM member CROSS JOIN invitation/);
 assert.match(statement,/ON CONFLICT\(author_subject\) DO NOTHING/);
});
test('author directory gives stored nickname priority over invite name',async()=>{
 let sql;
 const author=await loadTeamAuthors({query:async(s)=>{sql=s;return {rows:[{subject:'new-subject',name:'InviteName'},{subject:'new-subject',name:'ChosenName'},{subject:'other-subject',name:'Other'}]};}});
 assert.match(sql,/ORDER BY priority/);
 assert.equal(author('new-subject').name,'ChosenName');
 assert.equal(author('other-subject').name,'Other');
});
