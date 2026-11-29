import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeArenaHandler} from '../../api/gold/arena.js';
import {getObservation,listObservations} from '../lab/observations.mjs';
import {loadDemoHistory,loadDemoHistoryDetail} from '../lab/demo-history.mjs';
import {readFileSync} from 'node:fs';
const a='owner-a',b='owner-b',id='12345678-1234-4234-8234-123456789abc';
function response(){return {headers:{},setHeader(k,v){this.headers[k]=v;},end(value){this.body=JSON.parse(value||'null');}};}
test('contributors cannot approve or reject shared revisions even with forged role input',async()=>{
 for(const kind of ['approve_demo','request_changes']){
  const calls=[],db={async query(sql,args){calls.push([sql,args]);return {rows:[]};},release(){}};
  const handler=makeArenaHandler({authenticate:async()=>b,isAdmin:()=>null,pool:()=>({connect:async()=>db})});
  const res=response();await handler({method:'POST',headers:{origin:'https://treasury.suezcanal.xyz'},body:{action:'review',kind,role:'administrator',subject:a}},res);
  assert.equal(res.statusCode,403);
  assert.ok(!calls.some(([sql])=>sql.includes('INSERT INTO treasury.strategy_library_review')));
 }
});
test('private history list and both detail types require the authenticated owner',async()=>{
 const calls=[],db={async query(sql,args){calls.push([sql,args]);return {rows:[]};}};
 assert.deepEqual(await loadDemoHistory(db,b,new URLSearchParams()),{sessions:[],nextCursor:null});
 for(const kind of ['arena','classic'])assert.equal(await loadDemoHistoryDetail(db,b,kind,id),null);
 const queries=calls.filter(([sql])=>sql.includes('FROM treasury.gold_arena')||sql.includes('FROM treasury.treasury_demo'));
 assert.equal(queries.length,3);
 for(const [sql,args] of queries){assert.match(sql,/author_subject=\$1/);assert.doesNotMatch(sql,/OR stopped_at IS NOT NULL/);assert.equal(args[0],b);}
});
test('inspect rejects another owner session even when the caller knows the UUID',async()=>{
 const calls=[],db={async query(sql,args){calls.push([sql,args]);return {rows:[]};},release(){}};
 const handler=makeArenaHandler({authenticate:async()=>b,isAdmin:()=>null,pool:()=>({connect:async()=>db})});
 const res=response();await handler({method:'POST',headers:{origin:'https://treasury.suezcanal.xyz'},body:{action:'inspect',id,subject:a}},res);
 assert.equal(res.statusCode,400);
 const query=calls.find(([sql])=>sql.includes('FROM treasury.gold_arena WHERE id='));
 assert.match(query[0],/author_subject=\$2/);assert.deepEqual(query[1],[id,b]);
});
test('trade annotations and attachment retrieval carry viewer owner filter',async()=>{
 const queries=[],db={async query(sql,args){queries.push([sql,args]);return {rows:[]};}};
 assert.equal(await getObservation(db,id,b),null);await listObservations(db,null,b);
 for(const [sql,args] of queries){assert.match(sql,/author_subject=\$2/);assert.match(sql,/trade_review/);assert.equal(args[1],b);}
 await assert.rejects(()=>getObservation(db,id),RangeError);
});
test('AI job updates include subject and device generation, migration closes team history policy',()=>{
 const source=readFileSync(new URL('../local-agent.js',import.meta.url),'utf8');
 for(const field of ["evidence_key","status='completed',result","status='failed',result"]){
  assert.ok(source.split('\n').some(line=>line.includes(field)&&line.includes('WHERE id=$1 AND subject=$3 AND generation=$4')));
 }
 const sql=readFileSync(new URL('../multi-account-privacy-schema.sql',import.meta.url),'utf8');
 assert.match(sql,/DROP POLICY IF EXISTS arena_team_history_read/);
 assert.match(sql,/author_subject = NULLIF\(current_setting/);
 assert.match(sql,/tradeReview/);
});
