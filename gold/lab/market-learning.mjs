// Prospective, bounded research learner. No future outcomes or automatic promotion.
const key=x=>[x.regime,x.side,x.costBand].join(':');
const contextKey=x=>x?.macroContext?.coverage>0?'context:'+key(x)+':'+(x.macroContext.rateSource??'none')+':'+x.macroContext.rates+':'+x.macroContext.risk:null;
export function learningFeatures(signal,regime){
 const fraction=signal.estimatedCostUsdPerOz/signal.targetUsdPerOz;
 if(![1,-1].includes(signal.side)||!Number.isFinite(fraction)||fraction<0)return null;
 return {regime:regime?.regime??signal.regime??'unknown',side:signal.side,costBand:fraction<=.1?'low':fraction<=.2?'mid':'high'};
}
export function observeOutcome(model,features,r){
 if(!features||!Number.isFinite(r))return;
 const keys=[key(features),contextKey(features)].filter(Boolean);
 // Winsorization applies only to learning, not to actual P&L.
 const x=Math.max(-4,Math.min(4,r));for(const k of keys){const s=model[k]??={n:0,sum:0,sumSq:0,wins:0};s.n++;s.sum+=x;s.sumSq+=x*x;s.wins+=r>0?1:0;}
}
export function forecastOutcome(model,features){
 const s=features?model?.[key(features)]:null,n=s?.n??0;
 const mean=(s?.sum??0)/(n+20); // 20 neutral pseudo-observations
 const variance=n>1?Math.max(0,(s.sumSq-s.sum*s.sum/n)/(n-1)):1;
 const uncertainty=Math.sqrt((variance*n+20)/(n+20)/(n+20));
 const context=contextKey(features),cs=context?model?.[context]:null,cn=cs?.n??0,weight=cn/(cn+30),contextMean=cn?cs.sum/cn:mean;
 return {n,contextN:cn,meanR:mean+(contextMean-mean)*weight,uncertainty,lowerR:mean-1.64*uncertainty,winRate:(1+(s?.wins??0))/(2+n)};
}
export function rankCandidates(candidates){
 // Prefer higher posterior expectancy, then smaller cost/target; deterministic ties.
 return [...candidates].sort((a,b)=>b.forecast.meanR-a.forecast.meanR||a.costFraction-b.costFraction||a.id.localeCompare(b.id));
}

// Research-only screening, frozen before evaluation. Small samples never qualify.
// Pool only the same regime; do not infer directional edge from the entire strategy.
export function qualityEvidence(model,features){
 if(!features)return {allowed:false,reason:'quality_features_missing',n:0};
 const exact=model?.[key(features)],same=Object.entries(model??{}).filter(([k])=>k.startsWith(features.regime+':'+features.side+':')).map(([,v])=>v);
 const pooled=same.reduce((a,s)=>({n:a.n+s.n,sum:a.sum+s.sum,sumSq:a.sumSq+s.sumSq,wins:a.wins+s.wins}),{n:0,sum:0,sumSq:0,wins:0});
 const s=exact?.n>=20?exact:pooled;
 if(s.n<20)return {allowed:false,reason:'quality_insufficient_training',n:s.n};
 const mean=s.sum/s.n,variance=Math.max(0,(s.sumSq-s.sum*s.sum/s.n)/(s.n-1));
 // Heuristic screening bound, not a calibrated confidence interval; trades may be dependent.
 const shrunk=s.sum/(s.n+20),uncertainty=Math.sqrt((variance*s.n+20)/(s.n+20)**2);
 const lowerR=shrunk-uncertainty;
 return {allowed:mean>0&&lowerR>0,reason:mean>0&&lowerR>0?'quality_positive_training':'quality_nonpositive_or_uncertain',n:s.n,meanR:mean,lowerR,scope:exact?.n>=20?'exact':'same_regime_direction'};
}
