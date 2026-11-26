// Experimental, predeclared hypotheses; never used by existing demo definitions.
// Units: ATR-normalized thresholds, R = original stop distance, costs round-trip.
import {ADAPTIVE_STRATEGIES} from './optimized-profile.mjs';
import {INTRABAR_STRATEGIES} from './intrabar.mjs';
const p=(mode,body,location,cost,extra={})=>Object.freeze({mode,body,location,cost,...extra});
export const REFINEMENTS=Object.freeze({
 'TR-01':p('trend',.20,.60,.20,{maxExtension:1.25,rsiMax:72}),
 'TR-02':p('trend',.18,.60,.20,{maxExtension:1.10,rsiMax:74}),
 'TR-03':p('trend',.25,.65,.18,{maxExtension:1.00,rsiMax:70}),
 'TR-04':p('trend',.25,.65,.20,{maxExtension:1.50,rsiMax:76}),
 'MR-01':p('range',.15,.60,.18,{minWick:.25}),
 'MR-02':p('range',.12,.60,.18,{minWick:.30}),
 'MR-03':p('range',.15,.60,.20,{minWick:.20,rsiCross:true}),
 'MR-04':p('range',.15,.60,.18,{minWick:.25}),
 'BO-01':p('breakout',.20,.60,.18,{maxSpan:1.8}),
 'BO-02':p('breakout',.20,.60,.20,{maxSpan:2}),
 'BO-03':p('breakout',.25,.65,.18,{maxSpan:1.8}),
 'BO-04':p('breakout',.30,.65,.18,{maxSpan:1.8}),
 'BO-05':p('breakout',.20,.65,.18,{maxSpan:1.7}),
 'BO-06':p('breakout',.15,.60,.20,{maxSpan:1.8,retest:true}),
 'FB-01':p('range',.15,.65,.18,{minWick:.30}),
 'FB-02':p('range',.12,.65,.18,{minWick:.35}),
 'FB-03':p('range',.20,.65,.18,{minWick:.30}),
 'EV-01':p('breakout',.25,.65,.18,{maxSpan:1.8}),
 'EV-02':p('breakout',.30,.70,.18,{maxSpan:1.7}),
 'EV-03':p('range',.20,.65,.18,{minWick:.30}),
 'SC-01':p('trend',.20,.65,.20,{maxExtension:.8,rsiMax:70,targetR:1.3,pullOnly:true}),
 'SC-02':p('range',.15,.65,.15,{minWick:.30}),
 'SC-03':p('range',.20,.70,.15,{minWick:.35}),
 'SW-01':p('trend',.20,.60,.20,{maxExtension:2,rsiMax:78}),
 'SW-02':p('breakout',.25,.65,.20,{maxSpan:2}),
 'SW-03':p('trend',.20,.60,.20,{maxExtension:2,rsiMax:76}),
 'IM-01':p('trend',.20,.60,.18,{maxExtension:1.5,rsiMax:74}),
 'IM-02':p('trend',.20,.60,.18,{maxExtension:1.4,rsiMax:74}),
 'IM-03':p('trend',.25,.65,.18,{maxExtension:1.2,rsiMax:72}),
 'IB-01':p('intrabar',0,0,.18,{persistence:true}),
 'IB-02':p('intrabar',0,0,.18,{pullDepth:true}),
 'IB-03':p('intrabar',0,0,.18,{reclaim:true})
});
export const REFINED_STRATEGIES=Object.freeze([...ADAPTIVE_STRATEGIES,...INTRABAR_STRATEGIES].map(s=>Object.freeze({...s,version:5,refinement:REFINEMENTS[s.id],autoEligible:false,liveEligible:false})));
