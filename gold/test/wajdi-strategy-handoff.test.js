import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderDraftSummary} from '../draft-form.js';
import {baseDefinition,archivedLibraryEntry,listLibrary,resolveSelection} from '../lab/library-review.mjs';
import {makeDraftHandler} from '../../api/gold/drafts.js';
test('archive follows administrator attribution and preserves contributor approved definitions',async()=>{
 const base=baseDefinition('TR-01');
 assert.equal(archivedLibraryEntry(base,null,'matteo'),true);
 assert.equal(archivedLibraryEntry(base,'matteo','matteo'),true);
 assert.equal(archivedLibraryEntry(base,'wajdi','matteo'),false);
 const db={query:async()=>({rows:[{strategy_id:base.id,revision:2,definition:{...base,version:2},decision:'approve_demo',author_subject:'wajdi'}]})};
 const rows=await listLibrary(db,{admin:'matteo'});
 assert.equal(rows.find(x=>x.id===base.id).archived,false);
 assert.equal(rows.find(x=>x.id==='MR-01').archived,true);
 await assert.rejects(()=>resolveSelection(db,['MR-01'],'baseline',{}, {admin:'matteo',activeOnly:true}),/archived/);
 assert.equal((await resolveSelection(db,[base.id],'baseline',{}, {admin:'matteo',activeOnly:true}))[0].version,2);
 assert.equal((await resolveSelection(db,['MR-01'],'baseline',{}, {admin:'matteo'})).length,1);
});
test('readable strategy renders escaped rules and parameter table; not executable',()=>{
 const html=renderDraftSummary({title:'SMC <script>',entry:'MSS\nWait 50%',variables:[{name:'Risk',value:'1',unit:'%',explanation:'Equity'}],notes:'IFVG pending'});
 assert.match(html,/SMC &lt;script&gt;/);assert.match(html,/MSS\nWait 50%/);assert.match(html,/Strategy parameters/);assert.match(html,/1 %/);assert.match(html,/IFVG pending/);assert.match(html,/Research only/);
 assert.doesNotMatch(html,/<script>/);
});
test('same saved draft is readable for team members and editable only by owner',async()=>{
 const id='12345678-1234-4234-8234-123456789abc';
 const payload={title:'Wajdi SMC',idea:'Top down',entry:'Wait 50%',notes:'Questions for Wajdi'};
 const db={query:async sql=>({rows:sql.startsWith('SELECT r.revision,r.author_subject,r.payload')?[{revision:2,created_by:'wajdi',author_subject:'wajdi',payload,created_at:'2026-11-30'}]:[{subject:'wajdi',name:'Wajdi'}]})};
 const get=async actor=>{const res={setHeader(){},end(v){this.body=v}};await makeDraftHandler({authenticate:async()=>actor,db:()=>db})({method:'GET',url:'/api/gold/drafts?id='+id,headers:{}},res);return res.body};
 const owner=await get('wajdi'),other=await get('matteo');
 assert.match(owner,/Wait 50%/);assert.match(other,/Wait 50%/);assert.match(owner,/Edit strategy \/ continue interview/);assert.match(owner,/name="revision" value="2"/);assert.doesNotMatch(other,/id="draft-form"/);
});
