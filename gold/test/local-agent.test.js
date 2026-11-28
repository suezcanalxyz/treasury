import test from 'node:test';import assert from 'node:assert/strict';import {validQuestion,tokenDigest} from '../local-agent.js';import {renderAccountDashboard} from '../account-dashboard.js';
test('research question and bearer boundaries',()=>{assert.equal(validQuestion('  review paper trades  '),'review paper trades');assert.throws(()=>validQuestion(' '));assert.throws(()=>validQuestion('x'.repeat(2001)));assert.equal(tokenDigest('short'),null);assert.match(tokenDigest('a'.repeat(43)),/^[a-f0-9]{64}$/);});
test('account includes private research console',()=>{const h=renderAccountDashboard({nickname:'Member'});assert.match(h,/id="research-console"/);assert.match(h,/id="node-question"/);assert.match(h,/treasury-research-console.js/);});

test('remembered pairing is explicit, legacy compatible and trusted codes are short-lived',async()=>{
 const {browserAgent}=await import('../local-agent.js');
 for(const [remember,protocol,expectedInterval,expectedMinutes,trust] of [[true,undefined,'90 days',129600,false],[false,2,'2 hours',120,false],['true',2,'2 hours',120,false],[true,2,'10 minutes',10,true]]){
  const statements=[];
  const db={async query(sql,params){statements.push({sql,params});return {rows:[]};},release(){}};
  const result=await browserAgent({connect:async()=>db},'subject',{action:'pair',remember,protocol});
  const pair=statements.find(({sql})=>sql.startsWith('INSERT INTO treasury.local_research_node'));
  assert.deepEqual(pair.params,['subject',tokenDigest(result.token),expectedInterval,trust]);
  assert.equal(result.trustRequested,trust);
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
  assert.deepEqual(await nodeAgent({connect:async()=>db},'a'.repeat(43),{action:'poll',model:'qwen3:1.7b'},{macro:async()=>[],headlines:async()=>({items:[]})}),{ok:true,persistent:true,job:null});
  assert.ok(statements.includes('ROLLBACK TO SAVEPOINT research_snapshot'));
  assert.ok(statements.some(sql=>sql.includes('lease_until=NULL WHERE id=$1')));
  assert.equal(statements.at(-1),'COMMIT');
 }finally{
  if(previous===undefined)delete process.env.TREASURY_ADMIN_SUBJECT;
  else process.env.TREASURY_ADMIN_SUBJECT=previous;
 }
});
test('research notes SQL types both JSON removal operands',async()=>{
 const {researchSnapshotForDb}=await import('../local-research-snapshot.js');
 const db={async query(sql){
  if(sql.includes('strategy_observation'))assert.match(sql,/\(payload #- '\{screenshot,base64\}'::text\[\]\) - 'files'::text/);
  return {rows:[]};
 }};
 await researchSnapshotForDb(db,'subject');
});
test('poll delivers bounded conversation and weekly paper evidence for the paired account',async()=>{
 const {nodeAgent}=await import('../local-agent.js');
 const subject='paired-account';
 const previous=process.env.TREASURY_ADMIN_SUBJECT;
 process.env.TREASURY_ADMIN_SUBJECT=subject;
 const db={async query(sql,params){
  if(sql.startsWith('SELECT subject,generation'))return {rows:[{subject,generation:'generation'}]};
  if(sql.startsWith('SELECT generation,('))return {rows:[{generation:'generation',persistent:true}]};
  if(sql.startsWith("UPDATE treasury.local_research_job SET status='running'"))return {rows:[{id:'job',question:'What went wrong this week?'}]};
  if(sql.includes('GROUP BY t.strategy_id')){
   assert.deepEqual(params,[subject]);
   return {rows:[{strategy_id:'example',revision:2,trades:3,wins:1,realized:'-12.00'}]};
  }
  if(sql.startsWith('SELECT question,left(result')){
   assert.deepEqual(params,[subject]);
   return {rows:[{question:'Latest',answer:'Newest'},{question:'Earlier',answer:'Oldest'}]};
  }
  return {rows:[]};
 },release(){}};
 try{
  const result=await nodeAgent({connect:async()=>db},'a'.repeat(43),{action:'poll',model:'qwen3:1.7b'}, {macro:async()=>[],headlines:async()=>({items:[],stale:true})});
  assert.equal(result.job.snapshot.news.stale,true);
  assert.match(result.job.snapshot.answerFormat,/1–3 short statements/);
  assert.equal(result.job.snapshot.weeklyPaper.byStrategy[0].realized,'-12.00');
  assert.deepEqual(result.job.snapshot.conversation.map(turn=>turn.question),['Earlier','Latest']);
 }finally{
  if(previous===undefined)delete process.env.TREASURY_ADMIN_SUBJECT;
  else process.env.TREASURY_ADMIN_SUBJECT=previous;
 }
});


test('poll claims at most one queued research job and does not overlap active work',async()=>{
 const {nodeAgent}=await import('../local-agent.js');
 const previous=process.env.TREASURY_ADMIN_SUBJECT;
 process.env.TREASURY_ADMIN_SUBJECT='subject';
 let claimCount=0;
 const db={async query(sql,params){
  if(sql.startsWith('SELECT subject,generation'))return {rows:[{subject:'subject'}]};
  if(sql.startsWith('SELECT generation,('))return {rows:[{generation:'generation',persistent:true}]};
  if(sql.startsWith("UPDATE treasury.local_research_job SET status='running'")){
   claimCount++;
   assert.match(sql,/WHERE id=\(SELECT q\.id/);
   assert.match(sql,/NOT EXISTS \(SELECT 1 FROM treasury\.local_research_job active WHERE active\.subject=\$1 AND active\.generation=\$2 AND active\.status='running'\)/);
   assert.match(sql,/ORDER BY CASE WHEN q\.kind='chat' THEN 0 ELSE 1 END,q\.created_at,q\.id LIMIT 1 FOR UPDATE SKIP LOCKED/);
   assert.deepEqual(params,['subject','generation',false]);
  }
  return {rows:[]};
 },release(){}};
 try{
  const result=await nodeAgent({connect:async()=>db},'a'.repeat(43),{action:'poll',model:'qwen3:1.7b'});
  assert.equal(claimCount,1);
  assert.equal(result.job,null);
 }finally{
  if(previous===undefined)delete process.env.TREASURY_ADMIN_SUBJECT;
  else process.env.TREASURY_ADMIN_SUBJECT=previous;
 }
});

test('trusted device exchanges a one-time code, receives short sessions, and revocation fails closed',async()=>{
 const {nodeAgent,browserAgent}=await import('../local-agent.js');
 const previous=process.env.TREASURY_ADMIN_SUBJECT;
 process.env.TREASURY_ADMIN_SUBJECT='owner';
 const bootstrap='a'.repeat(43),device='b'.repeat(43),deviceDigest=tokenDigest(device);
 let row={subject:'owner',generation:'g',token_digest:tokenDigest(bootstrap),trust_requested:true,trusted_at:null,expires_at:Date.now()+600000,session_digest:null,session_expires_at:null,revoked_at:null};
 const calls=[];
 const db={async query(sql,params=[]){
  calls.push({sql,params});
  const auth=(hash,action)=>{
   if(row.revoked_at)return false;
   if(action==='exchange')return row.trust_requested&&!row.trusted_at&&row.token_digest===hash&&row.expires_at>Date.now();
   if(action==='session')return !!row.trusted_at&&row.token_digest===hash;
   return (!row.trust_requested&&!row.trusted_at&&row.token_digest===hash&&row.expires_at>Date.now())||!!(row.trusted_at&&row.session_digest===hash&&row.session_expires_at>Date.now());
  };
  if(sql.startsWith('SELECT subject,generation')){
   assert.match(sql,/CASE WHEN \$2='exchange'/);assert.match(sql,/session_expires_at>now\(\)/);
   return {rows:auth(...params)?[{subject:'owner',generation:'g'}]:[]};
  }
  if(sql.startsWith('SELECT generation,(')){
   assert.match(sql,/FOR UPDATE/);
   return {rows:auth(params[1],params[2])?[{generation:'g',persistent:true}]:[]};
  }
  if(sql.startsWith('UPDATE treasury.local_research_node SET token_digest=')){
   assert.equal(params[1],deviceDigest);
   row={...row,token_digest:params[1],trusted_at:Date.now(),expires_at:Date.now(),session_digest:null,session_expires_at:null};
  }
  if(sql.startsWith('UPDATE treasury.local_research_node SET session_digest=')){
   assert.match(sql,/interval '30 minutes'/);
   row.session_digest=params[1];row.session_expires_at=Date.now()+1800000;
  }
  if(sql.startsWith('UPDATE treasury.local_research_node SET revoked_at=')){
   row.revoked_at=Date.now();row.session_digest=null;row.session_expires_at=null;
  }
  return {rows:[],rowCount:1};
 },release(){}};
 const pool={connect:async()=>db};
 try{
  assert.equal(await nodeAgent(pool,bootstrap,{action:'poll',model:'qwen3:1.7b'}),null);
  assert.deepEqual(await nodeAgent(pool,bootstrap,{action:'exchange',deviceDigest}),{ok:true,trusted:true});
  assert.equal(await nodeAgent(pool,bootstrap,{action:'exchange',deviceDigest}),null);
  assert.equal(await nodeAgent(pool,device,{action:'poll',model:'qwen3:1.7b'}),null);
  const first=await nodeAgent(pool,device,{action:'session'});
  assert.equal(first.expiresInSeconds,1800);assert.equal(row.session_digest,tokenDigest(first.sessionToken));
  assert.equal((await nodeAgent(pool,first.sessionToken,{action:'poll',model:'qwen3:1.7b'})).persistent,true);
  const second=await nodeAgent(pool,device,{action:'session'});
  assert.notEqual(first.sessionToken,second.sessionToken);
  assert.equal(await nodeAgent(pool,first.sessionToken,{action:'heartbeat',model:'qwen3:1.7b'}),null);
  row.session_expires_at=Date.now()-1;
  assert.equal(await nodeAgent(pool,second.sessionToken,{action:'heartbeat',model:'qwen3:1.7b'}),null);
  const third=await nodeAgent(pool,device,{action:'session'});
  await browserAgent(pool,'owner',{action:'disconnect'});
  assert.equal(await nodeAgent(pool,third.sessionToken,{action:'poll',model:'qwen3:1.7b'}),null);
  assert.equal(await nodeAgent(pool,device,{action:'session'}),null);
 }finally{
  if(previous===undefined)delete process.env.TREASURY_ADMIN_SUBJECT;else process.env.TREASURY_ADMIN_SUBJECT=previous;
 }
});
