import {OPTIMIZED_STRATEGIES} from './optimized-profile.mjs';
// Fixed research hypotheses; neither exported to the UI nor applied to existing snapshots.
export const LOSS_IDS=Object.freeze(['TR-01','TR-02','MR-03','BO-06','BO-02','FB-03','SC-01','SC-02']);
const build=(early,giveback)=>Object.freeze(OPTIMIZED_STRATEGIES.map(s=>LOSS_IDS.includes(s.id)?Object.freeze({...s,lossControl:Object.freeze({early,giveback,tf:s.tf}),autoEligible:false,liveEligible:false}):s));
export const EARLY_LOSS=build(true,false);
export const GIVEBACK_LOSS=build(false,true);
export const COMBINED_LOSS=build(true,true);
