import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateBars,storeBars} from '../history-archive.js';
import {makeDraftHandler} from '../../api/gold/drafts.js';
import {renderDashboard} from '../dashboard.js';
const now=Date.parse('2026-11-24T16:00:00Z'),t=now-3600000;
test('history validates closed OHLC and never accepts fabricated future bars',()=>{
 const input={resolution:'H1',bars:[[t,3500,3505,3498,3501]]};
 assert.equal(validateBars(input,now)[0][0],new Date(t).toISOString());
 assert.throws(()=>validateBars({...input,bars:[[now,3500,3505,3498,3501]]},now));
 assert.throws(()=>validateBars({...input,bars:[[t,3500,3499,3498,3501]]},now));
 assert.throws(()=>validateBars({...input,bars:[input.bars[0],input.bars[0]]},now));
});
test('history writes are separate from executable tick storage and scoped to account',async()=>{
 let call;await storeBars({query:async(...args)=>{call=args;}},'account','H1',validateBars({resolution:'H1',bars:[[t,3500,3505,3498,3501]]},now));
 assert.match(call[0],/account_candle_archive/);assert.doesNotMatch(call[0],/account_quote_history/);assert.equal(call[1][0],'account');
});
test('strategy draft POST saves complete JSON and export returns exact revision',async()=>{
 const id='12345678-1234-4234-8234-123456789abc';let payload,revision=0;
 const db={async connect(){return this},release(){},async query(sql,args){
 if(sql.startsWith('SELECT current_revision'))return {rows:[{current_revision:0}]};
 if(sql.startsWith('INSERT INTO treasury.strategy_draft_revision')){revision=args[1];payload=JSON.parse(args[3]);}
 if(sql.startsWith('SELECT r.revision,r.author_subject,r.payload'))return {rows:[{revision,payload,created_at:'2026-11-24T15:00:00Z'}]};
 return {rows:[]};
 }};
 const handler=makeDraftHandler({authenticate:async()=> 'member',db:()=>db});
 const response=()=>({headers:{},setHeader(k,v){this.headers[k]=v},end(v){this.body=v}});
 const res=response();await handler({method:'POST',headers:{origin:'https://treasury.suezcanal.xyz','content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({title:'QA draft',idea:'Test breakout',timeframe:'5',variable_0_name:'ATR',variable_0_value:'14',variable_0_unit:'candles',variable_0_explanation:'Volatility window'}).toString()},res);
 assert.equal(res.statusCode,303);assert.equal(payload.title,'QA draft');assert.equal(payload.timeframe,5);assert.equal(payload.variables[0].value,'14');
 const out=response();await handler({method:'GET',url:'/api/gold/drafts?id='+id+'&format=json',headers:{}},out);
 assert.deepEqual(JSON.parse(out.body).payload,payload);assert.equal(JSON.parse(out.body).status,'DRAFTED');
});
test('trade ledger is in right sidebar; chart note button and modal are present',()=>{
 const html=renderDashboard({});
 assert.match(html,/id="chart-note-mode"/);assert.match(html,/<dialog id="chart-note-dialog"/);
 assert.match(html,/data-timeframe="133920"/);
 const sidebar=html.indexOf('class="sidebar right"'),ledger=html.indexOf('id="research-trades"');
 assert.ok(sidebar>=0&&ledger>sidebar);
});

test('native M15 archive validates closed aligned candles and rejects future or off-grid timestamps',()=>{
 assert.equal(validateBars({resolution:'M15',bars:[[now-900000,3500,3505,3498,3501]]},now).length,1);
 assert.throws(()=>validateBars({resolution:'M15',bars:[[now-60000,3500,3505,3498,3501]]},now));
});
test('shared draft library defaults to all authors and preserves explicit owner scope',async()=>{
 const draft={id:'12345678-1234-4234-8234-123456789abc',created_by:'other',current_revision:1,payload:{title:'Shared SMC <test>',riskPct:1,idea:'Shared research'}};
 const db={query:async sql=>({rows:sql.includes('strategy_draft d JOIN')?[draft]:[{subject:'other',name:'Other trader'},{subject:'member',name:'Current trader'}]})};
 const handler=makeDraftHandler({authenticate:async()=> 'member',db:()=>db});
 const get=async url=>{const res={setHeader(){},end(v){this.body=v}};await handler({method:'GET',url,headers:{}},res);return res.body;};
 const all=await get('/api/gold/drafts');
 assert.match(all,/Shared SMC &lt;test&gt;/);assert.match(all,/Other trader/);assert.match(all,/Research draft/);assert.match(all,/next-metrics/);
 const own=await get('/api/gold/drafts?account=member');assert.doesNotMatch(own,/Shared SMC/);
});
