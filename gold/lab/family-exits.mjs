// Predeclared exit challenger. Research only; hard stops, targets, deadlines and risk unchanged.
const freeze=x=>Object.freeze(x);
const trend=freeze({invalidR:.55,stallR:.35,stallBars:3,minProgressR:.2,breakEvenR:.8,lockR:1.15,lockedProfitR:.25,trailDistanceR:.8,bufferR:.05});
const range=freeze({invalidR:.4,stallR:.25,stallBars:2,minProgressR:.25,breakEvenR:.45,lockR:.7,lockedProfitR:.15,trailDistanceR:.45,bufferR:.05});
const breakout=freeze({invalidR:.35,stallR:.3,stallBars:2,minProgressR:.25,breakEvenR:.65,lockR:.95,lockedProfitR:.2,trailDistanceR:.65,bufferR:.05});
const micro=freeze({invalidR:.35,stallR:.25,stallBars:1,minProgressR:.2,breakEvenR:.45,lockR:.7,lockedProfitR:.15,trailDistanceR:.35,bufferR:.05});
export const FAMILY_EXIT_POLICIES=freeze({TR:trend,SW:trend,MR:range,FB:range,BO:breakout,SC:micro,IB:micro});
export function familyExit(position,mark,at,fee,closedBar){
 const policy=FAMILY_EXIT_POLICIES[position?.exitFamily];
 if(!policy)return null;
 const {side,entry,openedAt,stopUsdPerOz:R,mfe}=position,tf=position.adaptive?.tf,elapsed=at-openedAt;
 if(![side,entry,openedAt,R,mfe,tf,mark,at,fee].every(Number.isFinite)||![1,-1].includes(side)||R<=0||tf<=0||fee<0||elapsed<0)return null;
 const net=side*(mark-entry)-fee,best=mfe-fee,barMs=tf*60000;
 const adverse=closedBar&&[closedBar.t,closedBar.o,closedBar.c].every(Number.isFinite)&&closedBar.t>=openedAt&&closedBar.t+barMs<=at&&side*(closedBar.c-closedBar.o)<0&&side*(closedBar.c-entry)<0;
 if(adverse&&best<policy.minProgressR*R&&net<=-policy.invalidR*R)return 'family_structure_invalidated';
 if(elapsed>=policy.stallBars*barMs&&best<policy.minProgressR*R&&net<=-policy.stallR*R)return 'family_stalled';
 return null;
}
export function familyProtection(position){
 const p=FAMILY_EXIT_POLICIES[position?.exitFamily];
 if(!p)return position?.protection;
 const {breakEvenR,lockR,lockedProfitR,trailDistanceR,bufferR}=p;
 return {breakEvenR,lockR,lockedProfitR,trailDistanceR,bufferR};
}
