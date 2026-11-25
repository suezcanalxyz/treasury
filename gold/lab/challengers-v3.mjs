import {MATCHED_CHALLENGERS} from './challengers-v2.mjs';
// Predeclared signal-quality hypothesis; fixed risk, no live eligibility.
// Other families remain unchanged controls, not newly optimized strategies.
export const V3_IDS=Object.freeze(['TR-01','TR-02','TR-03','TR-04','SC-01','SC-02','SC-03','MR-01','MR-02','MR-03','FB-01','FB-02','FB-03','BO-01','BO-02','BO-03','BO-04','BO-05','BO-06']);
export const V3_CHALLENGERS=Object.freeze(MATCHED_CHALLENGERS.map(s=>V3_IDS.includes(s.id)?Object.freeze({...s,version:3,qualityFilter:true,risk:Object.freeze({...s.risk}),autoEligible:false,liveEligible:false}):s));
