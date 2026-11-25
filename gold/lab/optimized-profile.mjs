import {V3_CHALLENGERS} from './challengers-v3.mjs';
// Fixed experiment, no automatic live eligibility. Only exits differ from V3.
// R is original stop distance in USD/oz; costs are accounted on executable marks.
export const PROFIT_PROTECTION=Object.freeze({breakEvenR:.6,lockR:1,lockedProfitR:.25,trailDistanceR:.65,bufferR:.05});
export const OPTIMIZED_STRATEGIES=Object.freeze(V3_CHALLENGERS.map(s=>Object.freeze({...s,protection:PROFIT_PROTECTION,autoEligible:false,liveEligible:false})));
