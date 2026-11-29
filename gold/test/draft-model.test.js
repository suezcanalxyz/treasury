import test from 'node:test';
import assert from 'node:assert/strict';
import {validateDraft} from '../draft-model.js';
test('minimal draft has no invented trading defaults',()=>{
 const d=validateDraft({title:'Idea'});
 assert.equal(d.timeframe,null);assert.equal(d.riskPct,null);assert.equal(d.stop,null);assert.equal(d.direction,'unspecified');
});
test('complete research draft retains units and explanations',()=>{
 const d=validateDraft({title:'Breakout',idea:'Observe range',timeframe:'5',riskPct:'0.5',maxSpread:0.4,direction:'both',stop:{mode:'usd_per_ounce',value:5},target:{mode:'rule',explanation:'Exit at range boundary'},variables:[{name:'Range',value:'20',unit:'minutes',explanation:'Observation window'}]});
 assert.equal(d.timeframe,5);assert.equal(d.stop.value,5);assert.equal(d.target.value,null);assert.equal(d.variables[0].unit,'minutes');
});
test('reject invalid and injected lifecycle values',()=>{
 for(const input of [{title:' '},{title:'x',riskPct:true},{title:'x',timeframe:'1e2'},{title:'x',timeframe:1.5},{title:'x',maxSpread:-1},{title:'x',status:'DEVELOPED'},{title:'x',stop:{mode:'percent',value:101}},{title:'x',target:{mode:'rule'}},{title:'x',notes:'x'.repeat(12001)}])assert.throws(()=>validateDraft(input),RangeError);
});
test('reject duplicate variable names and require explanations',()=>{
 assert.throws(()=>validateDraft({title:'x',variables:[{name:'ATR',explanation:'a'},{name:'atr',explanation:'b'}]}),RangeError);
 assert.throws(()=>validateDraft({title:'x',variables:[{name:'ATR'}]}),RangeError);
});
import {renderDraftForm,draftFromForm} from '../draft-form.js';
test('mobile draft form preserves all three intervals and multiple methods',()=>{
 const form=new URLSearchParams('title=London&intervals=60&intervals=15&intervals=1&direction=both&methods=fvg&methods=smc&methods=sessions');
 const d=validateDraft(draftFromForm(form));
 assert.deepEqual([d.timeframe,d.timeframe2,d.timeframe3],[60,15,1]);
 assert.deepEqual(d.methods,['fvg','smc','sessions']);
 const html=renderDraftForm(d);assert.equal((html.match(/data-multi="timeframes"/g)||[]).length,1);assert.match(html,/name="intervals" value="60" checked/);assert.match(html,/name="intervals" value="1" checked/);assert.doesNotMatch(html,/name="timeframe2"/);assert.match(html,/name="methods" value="smc" checked/);
 assert.throws(()=>validateDraft({...d,timeframe2:60}),RangeError);
 assert.throws(()=>validateDraft({...d,methods:['unknown']}),RangeError);
 const legacy=validateDraft({title:'Old',timeframe:7});assert.match(renderDraftForm(legacy),/value="7" checked/);
});
