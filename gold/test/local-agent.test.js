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
