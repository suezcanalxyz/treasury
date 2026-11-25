import {ADAPTIVE_STRATEGIES} from './optimized-profile.mjs';
export const TARGET_IDS=Object.freeze(['TR-01','TR-04','MR-01','MR-02','MR-03','BO-06','FB-01','FB-03','SC-01','SC-02','SC-03']);
const make=(structure,exit)=>Object.freeze(ADAPTIVE_STRATEGIES.map(s=>TARGET_IDS.includes(s.id)?Object.freeze({...s,...(structure?{structureTrial:true}:{}),...(exit?{exitTrial:true}:{}),autoEligible:false,liveEligible:false}):s));
export const STRUCTURE_TRIAL=make(true,false);
export const EXIT_TRIAL=make(false,true);
export const COMBINED_TRIAL=make(true,true);
