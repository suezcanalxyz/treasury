import {OPTIMIZED_STRATEGIES} from './optimized-profile.mjs';
// Predeclared paper experiment, not a third UI profile or a live strategy.
export const MICRO_IDS=Object.freeze(['TR-01','SC-01','SC-02','SC-03']);
export const MICRO_ENTRY=Object.freeze(OPTIMIZED_STRATEGIES.map(s=>MICRO_IDS.includes(s.id)?Object.freeze({...s,microEntry:true,autoEligible:false,liveEligible:false}):s));
export const MICRO_DYNAMIC=Object.freeze(MICRO_ENTRY.map(s=>MICRO_IDS.includes(s.id)?Object.freeze({...s,dynamicTakeProfit:true,protection:Object.freeze({breakEvenR:.85,lockR:1.15,lockedProfitR:.25,trailDistanceR:.65,bufferR:.05}),autoEligible:false,liveEligible:false}):s));
