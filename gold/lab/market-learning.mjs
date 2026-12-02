// Prospective, bounded research learner. No future outcomes or automatic promotion.
const key=x=>[x.regime,x.side,x.costBand].join(':');
export function learningFeatures(signal,regime){
 const fraction=signal.estimatedCostUsdPerOz/signal.targetUsdPerOz;
 if(![1,-1].includes(signal.side)||!Number.isFinite(fraction)||fraction<0)return null;
 return {regime:regime?.regime??signal.regime??'unknown',side:signal.side,costBand:fraction<=.1?'low':fraction<=.2?'mid':'high'};
}
export function observeOutcome(model,features,r){
 if(!features||!Number.isFinite(r))return;
 const s=model[key(features)]??={n:0,sum:0,sumSq:0,wins:0};
 // Winsorization applies only to learning, not to actual P&L.
 const x=Math.max(-4,Math.min(4,r));s.n++;s.sum+=x;s.sumSq+=x*x;s.wins+=r>0?1:0;
}
export function forecastOutcome(model,features){
 const s=features?model?.[key(features)]:null,n=s?.n??0;
 const mean=(s?.sum??0)/(n+20); // 20 neutral pseudo-observations
 const variance=n>1?Math.max(0,(s.sumSq-s.sum*s.sum/n)/(n-1)):1;
 const uncertainty=Math.sqrt((variance*n+20)/(n+20)/(n+20));
 return {n,meanR:mean,uncertainty,lowerR:mean-1.64*uncertainty,winRate:(1+(s?.wins??0))/(2+n)};
}
export function rankCandidates(candidates){
 // Prefer higher posterior expectancy, then smaller cost/target; deterministic ties.
 return [...candidates].sort((a,b)=>b.forecast.meanR-a.forecast.meanR||a.costFraction-b.costFraction||a.id.localeCompare(b.id));
}
