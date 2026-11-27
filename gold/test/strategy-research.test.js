import test from 'node:test';
import assert from 'node:assert/strict';
import {validateResearch,saveResearch} from '../lab/strategy-research.mjs';
import {baseDefinition} from '../lab/library-review.mjs';
import {renderDashboard} from '../dashboard.js';
import {readFileSync} from 'node:fs';
const f={name:'chart.jpg',mime:'image/jpeg',base64:Buffer.from([255,216,255,217]).toString('base64'),note:'At London open'};
const research={title:'Trend revision',note:'Confirm entry rule',parameters:[{id:'custom-1',name:'Session regime',value:'Quiet',note:'Observe before breakout',choices:['Quiet','Active']}],files:[f,{...f,name:'chart2.jpg',note:'Exit'}]};
test('research validates and preserves multiple file notes, choices and annotations',()=>{
 const r=validateResearch(research);assert.equal(r.files.length,2);assert.equal(r.files[1].note,'Exit');assert.equal(r.parameters[0].note,'Observe before breakout');assert.equal(r.parameters[0].choices.length,2);assert.equal(r.executable,false);
 for(const input of [{...research,parameters:[...research.parameters,...research.parameters]},{...research,parameters:[{...research.parameters[0],value:'unknown'}]},{...research,files:[{...f,mime:'text/html'}]},{...research,files:Array(9).fill(f)}])assert.throws(()=>validateResearch(input),RangeError);
});
test('a screenshot-only idea keeps the chart timezone and relative image marker',()=>{
 const input={title:'Opening range',context:{timezone:'Africa/Tunis',window:'09:00–10:30'},files:[{...f,marker:{x:.25,y:.7}}]};
 const result=validateResearch(input);
 assert.equal(result.note,'');
 assert.equal(result.context.timezone,'Africa/Tunis');
 assert.equal(result.context.window,'09:00–10:30');
 assert.deepEqual(result.files[0].marker,{x:.25,y:.7});
 assert.throws(()=>validateResearch({...input,context:{timezone:'not-a-zone'}}),RangeError);
 assert.throws(()=>validateResearch({...input,files:[{...f,marker:{x:1.5,y:0}}]}),RangeError);
});
test('one save writes reviewed candidate revision and full research JSON in caller transaction',async()=>{
 const calls=[];const db={query:async(sql,args)=>{calls.push([sql,args]);if(sql.startsWith('SELECT max'))return {rows:[{head:null}]};if(sql.startsWith('INSERT INTO treasury.strategy_observation'))return {rows:[{id:'obs',created_at:'now'}]};return {rows:[]};}};
 const def=baseDefinition('TR-01');const saved=await saveResearch(db,'author',{strategyId:'TR-01',expectedRevision:1,definition:{...def,title:research.title,thesis:'test'},research});assert.equal(saved.revision,2);const r=JSON.parse(calls.at(-1)[1][1]);assert.equal(r.revision,2);assert.equal(r.files.length,2);assert.equal(r.definition.risk.riskPct,def.risk.riskPct);assert.equal(calls.filter(c=>c[0].startsWith('INSERT')).length,2);
});
test('new idea saves a non executable single JSON record',async()=>{
 const db={query:async(sql,args)=>{assert.match(sql,/INSERT INTO treasury.strategy_observation/);assert.equal(JSON.parse(args[1]).strategyId,null);return {rows:[{id:'idea'}]};}};assert.equal((await saveResearch(db,'member',{research})).id,'idea');
});
test('one builder save, multiple attachment picker, annotations and customizable parameter options',()=>{
 const html=renderDashboard({});assert.equal((html.match(/id="observation-save"/g)||[]).length,1);assert.match(html,/id="observation-image" type="file" multiple data-rule-upload/);assert.match(html,/id="observation-context-fields" open/);assert.match(html,/<template id="rule-group-template">[\s\S]*?data-rule-upload[\s\S]*?<\/template>/);assert.match(html,/id="add-rule-group"/);assert.doesNotMatch(html,/id="parameter-add"/);assert.doesNotMatch(html,/id="library-edit"|Submit revision for review/);
 const js=readFileSync(new URL('../../public/treasury-library.js',import.meta.url),'utf8');assert.match(js,/action:'save_research'/);assert.match(js,/Replace file/);assert.match(js,/Delete option/);assert.match(js,/Parameter annotation/);assert.doesNotMatch(js,/action:'save_revision'|action:'save_observation'/);
});

test('rule groups keep independent hours and their attachments',()=>{
 const input={
  title:'Two sessions',
  groups:[{id:'london',name:'London open',context:{timezone:'Europe/London',window:'08:00–09:00'}}],
  files:[{...f,groupId:'london'}]
 };
 const result=validateResearch(input);
 assert.equal(result.groups[0].context.window,'08:00–09:00');
 assert.equal(result.files[0].groupId,'london');
 assert.throws(()=>validateResearch({...input,groups:[]}),/Unknown attachment group/);
});

test('media references survive on main and named rules without permitting unsafe URL schemes',()=>{
 const input={
  title:'News context',
  context:{mediaUrl:'https://example.org/profile',mediaNote:'Watch this profile around the open'},
  groups:[{id:'us',name:'US open',context:{mediaUrl:'https://example.org/feed',mediaNote:'Watch before entry'}}]
 };
 const saved=validateResearch(input);
 assert.equal(saved.context.mediaNote,'Watch this profile around the open');
 assert.equal(saved.groups[0].context.mediaUrl,'https://example.org/feed');
 assert.throws(()=>validateResearch({...input,context:{mediaUrl:'javascript:alert(1)'}}),RangeError);
 assert.throws(()=>validateResearch({...input,context:{mediaUrl:'https://user:password@example.org/'}}),RangeError);
});
