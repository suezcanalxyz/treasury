import test from 'node:test';
import assert from 'node:assert/strict';
import {validateObservation,saveObservation,listObservations,getObservation} from '../lab/observations.mjs';
import {renderDashboard} from '../dashboard.js';
import {readFileSync} from 'node:fs';
const jpeg={mime:'image/jpeg',base64:Buffer.from([255,216,255,217]).toString('base64')};
const payload={strategyId:'TR-01',revision:1,title:'Review of trend',note:'Manual observation',screenshot:jpeg};
test('manual observations save JSON with bounded validated screenshot and no executable fields',async()=>{
 const r=validateObservation({...payload,executable:true});assert.equal(r.executable,false);assert.equal(r.screenshot.bytes,4);assert.match(r.screenshot.sha256,/^[a-f0-9]{64}$/);
 const db={query:async(sql,args)=>{assert.match(sql,/INSERT INTO treasury.strategy_observation/);assert.equal(args[0],'member');const saved=JSON.parse(args[1]);assert.equal(saved.note,payload.note);assert.equal(saved.screenshot.base64,jpeg.base64);return {rows:[{id:'id',created_at:'now'}]};}};
 const result=await saveObservation(db,'member',payload);assert.equal(result.payload.screenshot.base64,undefined);
});
test('reject invalid screenshot, missing note, unknown revision or executable impersonation',async()=>{
 for(const patch of [{note:''},{strategyId:'unknown'},{revision:0},{screenshot:{mime:'image/svg+xml',base64:jpeg.base64}},{screenshot:{mime:'image/jpeg',base64:'YWJj'}},{screenshot:{mime:'image/jpeg',base64:'A'.repeat(900004)}}])assert.throws(()=>validateObservation({...payload,...patch}),RangeError);
 await assert.rejects(()=>saveObservation({query:async()=>({rows:[]})},'member',{...payload,revision:2}),/Revision not found/);
 assert.equal(validateObservation({title:'Idea',note:'Note',screenshot:null}).strategyId,null);
});
test('list strips screenshot base64 and full JSON access validates identifier',async()=>{
 await listObservations({query:async(sql,args)=>{assert.ok(sql.includes("payload #- '{screenshot,base64}'"));assert.deepEqual(args,['TR-01','member']);return {rows:[]};}},'TR-01','member');
 await assert.rejects(()=>getObservation({},'invalid','member'),RangeError);
});
test('single control center: switch in session panel, single start, one catalog with edit and image form',()=>{
 const html=renderDashboard({});assert.equal((html.match(/>Start demo</g)||[]).length,1);assert.equal((html.match(/>Stop demo</g)||[]).length,1);
 assert.ok(html.indexOf('data-account-mode="demo"')>html.indexOf('<aside class="sidebar right">'));
 assert.match(html,/id="observation-image" type="file"/);assert.match(html,/id="observation-note"/);assert.doesNotMatch(html,/id="prompt-form"|id="portfolio-start-form"|id="broker-strategy"|href="\/gold-arena.html"/);
 const js=readFileSync(new URL('../../public/treasury-library.js',import.meta.url),'utf8');assert.match(js,/edit.onclick=\(\)=>openStrategy\(s.id\)/);assert.match(js,/action:'save_research'/);assert.match(js,/createImageBitmap/);assert.match(js,/mode\(\)==='demo'/);
});
