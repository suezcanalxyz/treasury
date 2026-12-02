import test from 'node:test';
import assert from 'node:assert/strict';
import {auditArm,enabled,costAllowed,rangeContextAllowed,compressionRetest,quoteContinuity,recordAuditTrade,AUDIT_REGISTER} from '../lab/session-audit.mjs';
test('audit is restricted to explicit historical arms',()=>{
 assert.equal(auditArm({mode:'paper_optimized',sessionAuditArm:'combined'}),null);
 assert.equal(auditArm({mode:'historical_price_only',sessionAuditArm:'unknown'}),null);
 assert.equal(auditArm({mode:'historical_price_only',sessionAuditArm:'combined'}),'combined');
 assert.equal(enabled('cost','micro'),false);
 assert.equal(enabled('combined','micro'),true);
});
test('all 32 IDs registered exactly once',()=>{assert.equal(Object.keys(AUDIT_REGISTER).length,32);assert.equal(AUDIT_REGISTER['SC-01'],'micro_pullback');assert.equal(AUDIT_REGISTER['IM-02'],'silver_alignment');});
test('cost cap cannot exceed configured strategy cap',()=>{assert.equal(costAllowed({risk:{maxCostFraction:.15}},.16,1),false);assert.equal(costAllowed({risk:{maxCostFraction:.15}},.15,1),true);assert.equal(costAllowed({risk:{maxCostFraction:.3}},.23,1),false);assert.equal(costAllowed({risk:{}},0,1),false);});
test('weak higher trend is eligible only for local range and aligned entry',()=>{const s={id:'SC-02'},x={regime:'range'},h={regime:'trend_up',fast:100.6,slow:100,atr:1};assert.equal(rangeContextAllowed(s,x,h,1),true);assert.equal(rangeContextAllowed(s,x,h,-1),false);assert.equal(rangeContextAllowed(s,x,{...h,fast:102},1),false);assert.equal(rangeContextAllowed({id:'MR-01'},x,h,1),false);assert.equal(rangeContextAllowed(s,{regime:'mixed'},h,1),false);});
test('compression retest requires an observed prior breakout and non-opposing trends',()=>{
 const bars=Array.from({length:5},(_,i)=>({t:i*300000,o:100,h:101,l:99,c:100}));bars.push({t:1500000,o:100,h:102,l:100,c:101.5},{t:1800000,o:101.1,h:102,l:100.9,c:101.6});
 assert.equal(compressionRetest(bars,{atr:1,regime:'trend_up'},1),1);
 assert.equal(compressionRetest(bars,{atr:1,regime:'trend_up'},-1),0);
 assert.equal(compressionRetest(bars,{atr:1,regime:'trend_down'},1),0);
 assert.equal(compressionRetest(bars.slice(0,-1),{atr:1,regime:'trend_up'},1),0);
 const noRetest=bars.map((b,i)=>i===6?{...b,l:101.5}:b);assert.equal(compressionRetest(noRetest,{atr:1,regime:'trend_up'},1),0);
});
test('quote continuity never accepts future samples or a broken observation window',()=>{
 const at=180000,quotes=Array.from({length:181},(_,i)=>({at:i*1000,mid:100+i*.01}));
 assert.equal(quoteContinuity(quotes,at),true);assert.equal(quoteContinuity(quotes.filter(q=>q.at<60000||q.at>80000),at),false);
 assert.equal(quoteContinuity([...quotes,{at:at+1,mid:102}],at),false);assert.equal(quoteContinuity(quotes.slice(0,-1),at),false);
});
test('trade attribution aggregates all exits with explicit gap loss and net R',()=>{
 const a={};const p={entryRegime:'trend_up',initialRiskUsd:.1,openedAt:0,mfe:2,mae:-1,ounces:.01,entryCost:.3};
 recordAuditTrade(a,{id:'SC-01',version:4},p,{reason:'data_gap'},60000,-.05,{commissionPerSide:.05,slippagePerSide:.1});
 recordAuditTrade(a,{id:'SC-01',version:4},p,{reason:'target'},120000,.12,{commissionPerSide:.05,slippagePerSide:.1});
 const b=a['SC-01@4|trend_up'];assert.equal(b.n,2);assert.ok(Math.abs(b.net-.07)<1e-10);assert.ok(Math.abs(b.sumR-.7)<1e-10);assert.equal(b.byReason.data_gap.n,1);assert.equal(b.durationMs,180000);assert.equal(b.mfeUsd,.04);
});