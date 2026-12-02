// Independent research challengers: never change the frozen V2 controls.
export const variants=Object.freeze({
 V2:Object.freeze({entry:'next_m15_open',regime:'adx_gt_22',target:'fixed_2r',discount:false}),
 'V3.1':Object.freeze({entry:'m5_rejection',regime:'adx_gt_22',target:'fixed_2r',discount:false}),
 'V3.2':Object.freeze({entry:'next_m15_open',regime:'adx_gt_22',target:'fixed_2r',discount:true}),
 'V3.3':Object.freeze({entry:'next_m15_open',regime:'adx_rising',target:'fixed_2r',discount:false}),
 'V3.4':Object.freeze({entry:'next_m15_open',regime:'adx_gt_22',target:'partial_2r_3r',discount:false})
});
export function lowerTimeframeConfirmation(c){
 // A distinct challenger waits for a new completed M5 rejection AFTER M15 confirmation.
 // Caller must supply the independently detected rejection and the first following quote.
 if(!c||!['long','short'].includes(c.side)||![c.m15ConfirmedAt,c.m5CloseAt,c.m5Open,c.m5Close,c.m5Low,c.m5High,c.obLow,c.obHigh,c.entryAt].every(Number.isFinite))return false;
 if(c.m5CloseAt<=c.m15ConfirmedAt||c.m5CloseAt-c.m15ConfirmedAt>30*60000||c.entryAt!==c.m5CloseAt||c.obLow>=c.obHigh||c.m5Low>c.m5High||c.m5High<c.obLow||c.m5Low>c.obHigh)return false;
 return c.side==='long'?c.m5Close>c.obHigh&&c.m5Close>c.m5Open:c.m5Close<c.obLow&&c.m5Close<c.m5Open;
}
export function discountFvgConfirmation(c){
 if(!c||!['long','short'].includes(c.side)||![c.signalClose,c.rangeAvailableAt,c.fvgAvailableAt,c.rangeLow,c.rangeHigh,c.fvgLow,c.fvgHigh,c.obLow,c.obHigh,c.entryReference].every(Number.isFinite))return false;
 if(c.rangeAvailableAt>c.signalClose||c.fvgAvailableAt>c.signalClose||c.rangeHigh<=c.rangeLow||c.fvgHigh<=c.fvgLow||c.obHigh<=c.obLow||c.fvgSide!==c.side||c.fvgActive!==true)return false;
 const lo=Math.max(c.fvgLow,c.obLow),hi=Math.min(c.fvgHigh,c.obHigh),mid=(c.rangeLow+c.rangeHigh)/2;
 if(lo>=hi||c.entryReference<lo||c.entryReference>hi)return false;
 return c.side==='long'?c.entryReference<=mid:c.entryReference>=mid;
}
export function risingAdxConfirmation(adx,previous){
 return Number.isFinite(adx)&&Number.isFinite(previous)&&adx>22&&adx>previous;
}
// Proposed partial exit: 50% at 2R, remainder at 3R; 0.01-lot brokers may
// not permit the split. Reject rather than silently round or alter risk.
export function partialTargetPlan(p,lotStep,minLot){
 if(!p||!['long','short'].includes(p.side)||![p.lots,p.entry,p.initialR,lotStep,minLot].every(Number.isFinite)||lotStep<=0||minLot<=0||p.initialR<=0||p.lots<=0)return null;
 const half=p.lots/2,units=half/lotStep;
 if(half+1e-10<minLot||Math.abs(units-Math.round(units))>1e-8)return null;
 const s=p.side==='long'?1:-1;
 return {first:{lots:half,price:p.entry+s*2*p.initialR},second:{lots:half,price:p.entry+s*3*p.initialR}};
}
