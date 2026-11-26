// Opt-in candidate filters. No look-ahead: callers supply already closed bars.
export function refinementGate(s,x,bars,side,cost,target){
 const r=s.refinement;if(!r)return null;
 const p=x.p,span=p.h-p.l,body=side*(p.c-p.o),location=side===1?(p.c-p.l)/span:(p.h-p.c)/span;
 if(![span,body,location,x.atr,cost,target].every(Number.isFinite)||span<=0||x.atr<=0||cost<0||target<=0||![1,-1].includes(side))return 'v5_invalid';
 if(cost>target*r.cost)return 'v5_cost';
 if(body<r.body*x.atr||location<r.location)return 'v5_confirmation';
 if(r.maxSpan&&span>r.maxSpan*x.atr)return 'v5_expansion';
 if(r.mode==='trend'){
  if(![x.prevFast,x.rsi].every(Number.isFinite)||side*(p.c-x.prevFast)>r.maxExtension*x.atr||(side===1?x.rsi>r.rsiMax:x.rsi<100-r.rsiMax))return 'v5_exhaustion';
 }
 if(r.mode==='range'){
  const wick=side===1?Math.min(p.o,p.c)-p.l:p.h-Math.max(p.o,p.c);
  if(wick/span<r.minWick)return 'v5_rejection';
 }
 return null;
}
// Compression excludes both the breakout bar and the subsequent retest bar.
export function compressionRetest(bars,atr,hd){
 if(!Array.isArray(bars)||bars.length<8||!Number.isFinite(atr)||atr<=0)return 0;
 const base=bars.slice(-8,-2),b=bars.at(-2),p=bars.at(-1);
 const h=Math.max(...base.map(x=>x.h)),l=Math.min(...base.map(x=>x.l));
 if(![h,l,b.c,b.o,p.c,p.o,p.l,p.h].every(Number.isFinite)||h-l>4*atr)return 0;
 if(hd!==-1&&b.c>h+.08*atr&&b.c-b.o>.25*atr&&p.l<=h+.20*atr&&p.l>=h-.25*atr&&p.c>h+.08*atr&&p.c>p.o)return 1;
 if(hd!==1&&b.c<l-.08*atr&&b.o-b.c>.25*atr&&p.h>=l-.20*atr&&p.h<=l+.25*atr&&p.c<l-.08*atr&&p.c<p.o)return -1;
 return 0;
}
