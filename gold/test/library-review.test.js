import test from 'node:test';
import assert from 'node:assert/strict';
import {LIBRARY,baseDefinition,revisedDefinition,resolveSelection,saveLibraryRevision,reviewLibrary} from '../lab/library-review.mjs';
import {startArena} from '../lab/arena-store.mjs';
import {advanceArena,createArena,arenaSummary} from '../lab/arena.mjs';
const at=Date.UTC(2026,10,24,12),connectionId='11111111-1111-4111-8111-111111111111';
const base=baseDefinition('TR-01'),revision=revisedDefinition(base.id,2,{...base,title:'Reviewed trend',thesis:'Evidence based hypothesis',risk:{...base.risk,targetR:1.7}});
test('37 strategies include five original GOLD implementations and three Intrabar hypotheses; validated edit cannot change executable signal or grant live privileges',()=>{
 assert.equal(LIBRARY.length,37);
 assert.equal(revision.risk.targetR,1.7);assert.equal(revision.signal,base.signal);assert.equal(revision.autoEligible,false);
 assert.throws(()=>revisedDefinition(base.id,2,{...base,thesis:'x',risk:{...base.risk,riskPct:10}}));
 assert.throws(()=>revisedDefinition('BO-01',2,{...baseDefinition('BO-01'),thesis:'x',desk:'US'}));
});
test('selection resolves approved revision only, keeps pending version out and rejects duplicates',async()=>{
 const db={query:async()=>({rows:[{strategy_id:base.id,revision:3,definition:{...revision,version:3},decision:null},{strategy_id:base.id,revision:2,definition:revision,decision:'approve_demo'}]})};
 const rows=await resolveSelection(db,['TR-01','GOLD-001']);assert.equal(rows.length,2);assert.equal(rows[0].version,2);assert.equal(rows[1].version,1);await assert.rejects(()=>resolveSelection(db,['TR-01','TR-01']));
});
test('start demo snapshots only the individually selected approved definitions and requested virtual capital',async()=>{
 const queries=[];const db={query:async(sql,args)=>{queries.push({sql,args});if(sql.startsWith('SELECT r.*'))return {rows:[{strategy_id:base.id,revision:2,definition:revision,decision:'approve_demo'}]};if(sql.startsWith('SELECT c.id,q.tick_at'))return {rows:[{id:connectionId,tick_at:new Date(at-7200000),start_at:new Date(at)}]};if(sql.startsWith('SELECT id FROM treasury.treasury_demo'))return {rows:[]};if(sql.startsWith('WITH q AS'))return {rows:[]};if(sql.startsWith('SELECT resolution'))return {rows:[]};if(sql.startsWith('INSERT INTO treasury.gold_arena'))return {rows:[{id:'session',connection_id:connectionId,started_at:new Date(at),stopped_at:null,state:JSON.parse(args[2])}]};throw Error(sql);}};
 const a=await startArena(db,'member',{connectionId,ids:['MR-01','TR-01'],capital:100});
 assert.equal(a.allocated,200);assert.deepEqual(a.rows.map(x=>x.id),['MR-01','TR-01']);assert.equal(a.rows[1].definition.risk.targetR,1.7);assert.equal(a.rows[1].version,2);
 assert.match(queries.find(q=>q.sql.startsWith('SELECT c.id,q.tick_at')).sql,/environment='demo'/);assert.equal(a.lastTick,at);assert.equal(a.quotes,0);
 const matched=await startArena(db,'member',{connectionId,ids:['TR-01'],capital:100,variant:'paper_v2_matched'});assert.equal(matched.mode,'paper_v2_matched');assert.equal(matched.rows[0].definition.risk.riskPct,revision.risk.riskPct);assert.equal(matched.rows[0].definition.fixedRisk,true);assert.equal(matched.rows[0].definition.autoEligible,false);assert.equal(matched.rows[0].definition.liveEligible,false);assert.equal(matched.rows[0].definition.profile,'paper_v2');
 const v3=await startArena(db,'member',{connectionId,ids:['TR-01','EV-01'],capital:100,variant:'paper_v3_research'});assert.equal(v3.mode,'paper_v3_research');assert.equal(v3.rows[0].definition.version,3);assert.equal(v3.rows[0].definition.qualityFilter,true);assert.equal(v3.rows[0].definition.fixedRisk,true);assert.equal(v3.rows[0].definition.risk.riskPct,base.risk.riskPct);assert.equal(v3.rows[0].definition.autoEligible,false);assert.equal(v3.rows[0].definition.liveEligible,false);assert.equal(v3.rows[1].definition.version,2);assert.equal(v3.rows[1].external,true);
 const optimized=await startArena(db,'member',{connectionId,ids:['TR-01','EV-01'],capital:100,variant:'paper_optimized'});assert.equal(optimized.mode,'paper_optimized');assert.equal(optimized.rows[0].definition.protection.breakEvenR,.6);assert.equal(optimized.rows[0].definition.risk.riskPct,base.risk.riskPct);assert.equal(optimized.rows[0].definition.liveEligible,false);assert.equal(optimized.rows[1].external,true);
 const refined=await startArena(db,'member',{connectionId,ids:['TR-01','BO-06','SC-01','IB-01','EV-01'],capital:100,variant:'paper_refined'});
 assert.equal(refined.mode,'paper_refined');assert.equal(refined.adaptivePolicy,'adaptive_v1');assert.equal(refined.allocated,500);assert.equal(refined.equity,500);assert.equal(refined.realized,0);assert.equal(refined.trades,0);assert.equal(refined.open,0);
 assert.ok(refined.rows.every(x=>x.definition.version===5&&x.definition.refinement&&x.definition.liveEligible===false&&x.definition.autoEligible===false));
 assert.equal(refined.rows[4].external,true);assert.equal(optimized.rows[0].definition.refinement,undefined);
 await assert.rejects(()=>resolveSelection(db,['GOLD-001'],'paper_refined'),/unavailable/);
 const all=await startArena(db,'member',{connectionId,ids:LIBRARY.filter(s=>!['GOLD','IB'].includes(s.family)).map(s=>s.id),capital:100});assert.equal(all.allocated,2900);assert.equal(all.rows.length,29);await assert.rejects(()=>startArena(db,'member',{connectionId,ids:['GOLD-001'],capital:100}),/archived/);
 const offline={query:async sql=>({rows:[]})};await assert.rejects(()=>startArena(offline,'member',{connectionId,ids:['TR-01'],capital:100}),/online/);
});
test('reviewer must differ from author; optimistic revision conflict blocks overwrite',async()=>{
 const calls=[];const db={query:async(sql,args)=>{calls.push(sql);if(sql.startsWith('SELECT author_subject'))return {rows:[{author_subject:'creator'}]};if(sql.startsWith('SELECT max'))return {rows:[{head:2}]};return {rows:[]};}};
 await assert.rejects(()=>reviewLibrary(db,'creator',{strategyId:base.id,revision:2,kind:'approve_demo',content:'review'}),/different team member/);
 await reviewLibrary(db,'reviewer',{strategyId:base.id,revision:2,kind:'approve_demo',content:'Reviewed parameters'});
 assert.ok(calls.some(sql=>sql.startsWith('INSERT INTO treasury.strategy_library_review')));
 await assert.rejects(()=>saveLibraryRevision(db,'creator',{strategyId:base.id,expectedRevision:1,definition:revision,rationale:'new'}),/Revision changed/);
});
test('mixed original and new demo advances on real-shaped prospective quote, never changes stored revision',()=>{
 const s=createArena({ids:['GOLD-001','TR-01'],definitions:[baseDefinition('GOLD-001'),revision],capital:100,at});
 const next=advanceArena(s,{at:at+1000,bid:3500,ask:3500.15});
 assert.equal(next.legs[0].legacyState.tradeCount,0);assert.equal(arenaSummary(next).rows[1].version,2);assert.equal(next.legs[0].legacyState.warmup.ready,false);
});
