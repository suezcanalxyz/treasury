import test from 'node:test';import assert from 'node:assert/strict';
import {familyExit,familyProtection} from '../lab/family-exits.mjs';
import {evaluateExit} from '../lab/strategy-library.mjs';
const p={side:1,entry:3500,openedAt:0,stopUsdPerOz:2,targetUsdPerOz:4,holdMin:30,mfe:.1,adaptive:{tf:1,setup:'trend_pullback'},exitFamily:'TR'};
test('intrabar stalls sooner than trend; future candles never invalidate',()=>{
 assert.equal(familyExit(p,3499.3,60000,0,null),null);
 assert.equal(familyExit({...p,exitFamily:'IB'},3499.3,60000,0,null),'family_stalled');
 assert.equal(familyExit(p,3498.8,1000,0,{t:0,o:3500,c:3498.8}),null);
 assert.equal(familyExit(p,3498.8,60000,0,{t:0,o:3500,c:3498.8}),'family_structure_invalidated');
});
test('hard stop and target remain authoritative; unflagged protection stays unchanged',()=>{
 const ctx={commissionPerSide:.05};
 assert.equal(evaluateExit(p,{at:1000,bid:3497,ask:3497.1,slippagePerSide:0},ctx).reason,'stop');
 assert.equal(evaluateExit(p,{at:1000,bid:3504,ask:3504.1,slippagePerSide:0},ctx).reason,'target');
 assert.equal(familyProtection({...p,exitFamily:undefined,protection:null}),null);
});
test('family profit protection is monotonic and cannot loosen initial stop',()=>{
 const q={at:1000,bid:3501.3,ask:3501.4,slippagePerSide:0},ctx={commissionPerSide:.05};
 const z=evaluateExit({...p,exitFamily:'MR',mfe:1.3},q,ctx);
 assert.equal(z.action,'hold');assert.ok(z.nextStop>=3500.1);
 const short={...p,side:-1,exitFamily:'MR',mfe:1.3};
 const v=evaluateExit(short,{at:1000,bid:3498.6,ask:3498.7,slippagePerSide:0},ctx);
 assert.equal(v.action,'hold');assert.ok(v.nextStop<=3499.9);
});
