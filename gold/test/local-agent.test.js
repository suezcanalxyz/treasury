import test from 'node:test';import assert from 'node:assert/strict';import {validQuestion,tokenDigest} from '../local-agent.js';import {renderAccountDashboard} from '../account-dashboard.js';
test('research question and bearer boundaries',()=>{assert.equal(validQuestion('  review paper trades  '),'review paper trades');assert.throws(()=>validQuestion(' '));assert.throws(()=>validQuestion('x'.repeat(2001)));assert.equal(tokenDigest('short'),null);assert.match(tokenDigest('a'.repeat(43)),/^[a-f0-9]{64}$/);});
test('account includes private research console',()=>{const h=renderAccountDashboard({nickname:'Member'});assert.match(h,/id="research-console"/);assert.match(h,/id="node-question"/);assert.match(h,/treasury-research-console.js/);});

test('remembered pairing is explicit and leaves temporary codes at two hours',async()=>{
 const {browserAgent}=await import('../local-agent.js');
 for(const [remember,expectedInterval,expectedMinutes] of [[true,'90 days',129600],[false,'2 hours',120],['true','2 hours',120]]){
  const statements=[];
  const db={async query(sql,params){statements.push({sql,params});return {rows:[]};},release(){}};
  const result=await browserAgent({connect:async()=>db},'subject',{action:'pair',remember});
  const pair=statements.find(({sql})=>sql.startsWith('INSERT INTO treasury.local_research_node'));
  assert.deepEqual(pair.params,['subject',tokenDigest(result.token),expectedInterval]);
  assert.equal(result.expiresInMinutes,expectedMinutes);
 }
});

test('a failed research snapshot does not roll back the polling heartbeat',async()=>{
 const {nodeAgent}=await import('../local-agent.js');
 const {TREASURY_ADMIN_SUBJECT:previous}=process.env;
 process.env.TREASURY_ADMIN_SUBJECT='subject';
 const statements=[];
 const db={async query(sql){
  statements.push(sql);
  if(sql.startsWith('SELECT subject,generation'))return {rows:[{subject:'subject'}]};
  if(sql.startsWith('SELECT generation,('))return {rows:[{generation:'generation',persistent:true}]};
  if(sql.startsWith("UPDATE treasury.local_research_job SET status='running'"))return {rows:[{id:'job',question:'question'}]};
  if(sql.startsWith('SELECT * FROM treasury.gold_arena'))throw Object.assign(new Error('snapshot unavailable'),{code:'57014'});
  return {rows:[]};
 },release(){}};
 try{
  assert.deepEqual(await nodeAgent({connect:async()=>db},'a'.repeat(43),{action:'poll',model:'qwen3:1.7b'}),{ok:true,persistent:true,job:null});
  assert.ok(statements.includes('ROLLBACK TO SAVEPOINT research_snapshot'));
  assert.ok(statements.some(sql=>sql.includes('lease_until=NULL WHERE id=$1')));
  assert.equal(statements.at(-1),'COMMIT');
 }finally{
  if(previous===undefined)delete process.env.TREASURY_ADMIN_SUBJECT;
  else process.env.TREASURY_ADMIN_SUBJECT=previous;
 }
});
