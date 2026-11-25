import {STRATEGIES} from './strategy-library.mjs';
// Isolated paper challenger hypotheses, not validated or enabled in production.
const parameters=[[1.5,1.5],[1.25,1.5],[1.5,1.8],[1.5,2.5],[1.25,1.2],[1,1.2],[1.25,1.5],[1.5,1.5],[1.5,2],[1.5,2],[1.75,2.5],[1.75,2.5],[1.5,2],[1.75,2.5],[1.25,1.5],[1.25,1.5],[1.5,1.8],[2,2.5],[2,2.5],[2.5,3],[1,1.2],[1,1.2],[1.2,1.5],[2,3],[2.5,3],[2.5,3.5],[1.5,2],[1.5,2],[1.5,2]];
export const CHALLENGERS=Object.freeze(STRATEGIES.map((s,i)=>Object.freeze({...s,version:2,profile:'paper_v2',risk:Object.freeze({...s.risk,riskPct:1,stopATR:parameters[i][0],targetR:parameters[i][1]}),autoEligible:false,liveEligible:false})));
export function paperRiskBudget(equity,remaining){if(!Number.isFinite(equity)||!Number.isFinite(remaining)||equity<=0||remaining<=0)return 0;return Math.min(equity*.01,remaining);}

// Keep original risk budgets and limits so signal/exit changes can be evaluated separately from leverage.
export const MATCHED_CHALLENGERS=Object.freeze(CHALLENGERS.map(s=>Object.freeze({...s,fixedRisk:true,risk:Object.freeze({...s.risk,riskPct:STRATEGIES.find(b=>b.id===s.id).risk.riskPct})})));
