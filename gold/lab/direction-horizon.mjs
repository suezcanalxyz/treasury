// Research-only matched direction and holding-period challengers.
export const FORENSIC_IDS=Object.freeze(['TR-01','SC-01','IB-02','IB-03','MR-03','FB-01']);
export function horizonConfig(direction,minutes){
 if(!['same','reverse'].includes(direction)||![15,30,60].includes(minutes))throw Error('Invalid direction/horizon challenger');
 return Object.freeze({direction,minutes});
}
export function transformHorizonSignal(signal,config){
 if(!config||!signal?.side)return signal;
 if(![1,-1].includes(signal.side)||![signal.stopUsdPerOz,signal.targetUsdPerOz,signal.estimatedCostUsdPerOz].every(Number.isFinite)||signal.stopUsdPerOz<=0||signal.targetUsdPerOz<=0)throw Error('Invalid challenger signal');
 return {...signal,side:config.direction==='reverse'?-signal.side:signal.side,risk:{...signal.risk,holdMin:config.minutes},diagnostics:{...signal.diagnostics,originalSide:signal.side,researchDirection:config.direction,researchHorizon:config.minutes}};
}
