import test from 'node:test';
import assert from 'node:assert/strict';
import {readConversation,sendConversation,renderConversation} from '../strategy-conversation.js';
const id='93909f94-d2ba-40bb-bd1f-680e694283ff',rid='12345678-1234-4234-8234-123456789abc';
function fixture({owner='wajdi',revision=2,pending=0,existing=null}={}){
 const calls=[];let actor;
 const db={async query(sql,args=[]){calls.push([sql,args]);if(sql.includes('set_config'))actor=args[0];
 if(sql.startsWith('SELECT current_revision'))return {rows:args[1]===owner?[{current_revision:revision}]:[]};
 if(sql.startsWith('SELECT id,source_revision,request,reply'))return {rows:[{id:rid,request:'Question',state:'queued'}]};
 if(sql.startsWith('SELECT id,source_revision,request,state'))return {rows:existing?[existing]:[]};
 if(sql.startsWith('SELECT count'))return {rows:[{pending}]};
 if(sql.startsWith('INSERT INTO'))return {rows:[{id:rid,state:'queued'}]};
 return {rows:[]};},release(){}};
 return {pool:{connect:async()=>db},calls,actor:()=>actor};
}
const input={id,revision:2,requestId:rid,request:'  Explain my setup  '};
test('thread requires ownership and scoped transaction',async()=>{
 const f=fixture();assert.equal(await readConversation(f.pool,'other',id),null);
 assert.ok(!f.calls.some(([sql])=>sql.startsWith('SELECT id,source_revision')));
 const t=await readConversation(f.pool,'wajdi',id);assert.equal(t.revision,2);assert.equal(t.executionEnabled,false);assert.equal(f.actor(),'wajdi');
});
test('submission is revision bound and ownership bound',async()=>{
 const f=fixture();assert.equal(await sendConversation(f.pool,'other',input),null);
 await assert.rejects(sendConversation(f.pool,'wajdi',{...input,revision:1}),/updated/);
 assert.equal((await sendConversation(f.pool,'wajdi',input)).id,rid);
 const insert=f.calls.find(([sql])=>sql.startsWith('INSERT INTO'));assert.deepEqual(insert[1],[rid,id,2,'wajdi','Explain my setup']);
});
test('duplicate retry is idempotent and queue bounded',async()=>{
 const f=fixture({existing:{id:rid,source_revision:2,request:'Explain my setup',state:'answered'}});
 assert.equal((await sendConversation(f.pool,'wajdi',input)).state,'answered');
 assert.ok(!f.calls.some(([sql])=>sql.startsWith('INSERT INTO')));
 await assert.rejects(sendConversation(f.pool,'wajdi',{...input,request:'Different'}),/already used/);
 await assert.rejects(sendConversation(fixture({pending:5}).pool,'wajdi',input),/Five messages/);
});
test('invalid input rejected without database call',async()=>{
 const f=fixture();await assert.rejects(sendConversation(f.pool,'wajdi',{...input,request:' '.repeat(2)}),/Enter a message/);
 assert.equal(f.calls.length,0);
});
test('mobile conversation contains plain textarea and revision binding',()=>{
 const html=renderConversation(id,2);assert.match(html,/id="conversation-form"/);assert.match(html,/name="revision" value="2"/);assert.match(html,/maxlength="4000"/);assert.match(html,/no local AI/);assert.doesNotMatch(html,/broker orders/);
});
