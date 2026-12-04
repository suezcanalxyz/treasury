import {advanceResearchPaper,seedResearchPaper} from './paper-basket.js';
const MIN=60000;
// Preserve the frozen legacy transition, including its initial warm-up checks.
export function legacyTransition(s,state,q,previous){
 const settings={engine:'gold-research-v1',candidateId:s.id,libraryRisk:{riskPct:s.risk.riskPct,atrMultiple:s.risk.stopATR,targetR:s.risk.targetR,maxHoldMinutes:s.risk.holdMin,maxSpreadFraction:s.risk.maxCostFraction}};
 let prev=previous;
 if(!prev){
  const seed=Object.fromEntries([[15,'b15'],[60,'b1'],[240,'b4']].map(([tf,k])=>[k,state.bars[tf].closed.filter(b=>b.t+tf*MIN<=state.startedAt).map(b=>({t:b.t,open:b.o,high:b.h,low:b.l,close:b.c,first:b.t,last:b.t+tf*MIN-MIN}))]));
  const adequate=seed.b4.length>=50&&seed.b1.length>=50&&seed.b15.length>=28&&state.startedAt-seed.b4.at(-1).t<=9*3600000&&state.startedAt-seed.b1.at(-1).t<=3*3600000&&state.startedAt-seed.b15.at(-1).t<=45*60000&&seed.b15.slice(-13).every((b,i,a)=>!i||b.t-a[i-1].t===15*MIN);
  prev=adequate?seedResearchPaper(settings,state.capital,seed):null;
 }
 return {prev,next:advanceResearchPaper(prev,settings,state.capital,{...q,symbol:'XAUUSD'},q.at)};
}
