import test from 'node:test';
import assert from 'node:assert/strict';
import {saveChartResearch,loadChartResearch} from '../lab/research-link.mjs';
import {saveResearch} from '../lab/strategy-research.mjs';
import {renderChartAnnotations} from '../workspace.js';
import {renderDashboard} from '../dashboard.js';

test('chart and builder save distinct records with the same verified draft revision',async()=>{
 const records=[];
 const link={id:'12345678-1234-4234-8234-123456789abc',revision:2,source:'draft'};
 const db={async query(sql,args){
  if(sql.startsWith('SELECT 1'))return {rows:args[1]===2?[{}]:[]};
  if(sql.startsWith('INSERT')){
   assert.equal(args[0],'wajdi');
   records.push({id:String(records.length+1),payload:JSON.parse(args[1])});
   return {rows:[records.at(-1)]};
  }
  if(sql.includes("payload->>'kind'='chart_annotation'")){
   return {rows:records.filter(r=>r.payload.chart).map(r=>({id:r.id,chart:r.payload.chart,note:r.payload.note}))};
  }
  throw Error(sql);
 }};
 const t=1700000000000;
 await saveChartResearch(db,'wajdi',{link,t,price:3500,kind:'entry',note:'Range break'});
 await saveResearch(db,'wajdi',{link,research:{title:'London open',note:'Check the range break'}});
 assert.deepEqual(records.map(r=>r.payload.kind),['chart_annotation','strategy_research']);
 assert.ok(records.every(r=>r.payload.strategyId===link.id&&r.payload.revision===2&&r.payload.strategySource==='draft'));
 assert.deepEqual(await loadChartResearch(db,'wajdi'),[{id:'1',t,price:3500,kind:'entry',note:'Range break'}]);
 await assert.rejects(()=>saveChartResearch(db,'wajdi',{link:{...link,revision:9},t,price:3500,kind:'entry',note:'Bad link'}),/unavailable/);
 assert.match(renderChartAnnotations(),/id="chart-strategy-link"/);
 assert.match(renderDashboard(),/id="chart-note-mode" aria-pressed="false" data-text/);
});
