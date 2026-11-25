// Independent, causal price-structure hypotheses; no third-party source copied.
// Pivots are usable only after two complete right-hand candles, before the signal.
export function confirmedPivots(bars,w=2){
 const high=[],low=[];
 for(let i=w;i+w<bars.length;i++){const b=bars[i],a=bars.slice(i-w,i+w+1).filter((_,j)=>j!==w);if(a.every(x=>b.h>x.h))high.push({price:b.h,confirmedAt:bars[i+w].t});if(a.every(x=>b.l<x.l))low.push({price:b.l,confirmedAt:bars[i+w].t});}
 return {high,low};
}
export function structureEntry(s,x,bars,higher,quote,cost){
 const p=x.p,prev=bars.at(-2),atr=x.atr,span=p.h-p.l,body=p.c-p.o,ratio=atr/x.baseATR,hd=higher?.regime==='trend_up'?1:higher?.regime==='trend_down'?-1:0;
 const prior=bars.slice(-41,-1),{high,low}=confirmedPivots(prior),h=high.at(-1)?.price,l=low.at(-1)?.price;
 const diagnostics={regime:x.regime,atr,ratio,spread:quote.ask-quote.bid,cost,high:h??null,low:l??null,higherDirection:hd};
 const no=reason=>({side:0,reason,diagnostics});
 if(![atr,ratio,span,cost,quote.bid,quote.ask].every(Number.isFinite)||atr<=0||span<=0||ratio>2||span>2.2*atr)return no('structure_volatility');
 if(quote.ask-quote.bid>.35*atr||Math.abs(quote.bid-p.c)>.45*atr)return no('structure_execution');
 if(!Number.isFinite(h)||!Number.isFinite(l)||h<=l)return no('structure_pivots_unavailable');
 let side=0,setup='',level=0;
 if(['pullback','mtf','compression'].includes(s.signal)){
  // Close beyond a previously confirmed pivot, or retest a pivot crossed in one of the last four closed bars.
  const history=prior.slice(-4);
  const upBreak=prev.c<=h&&p.c>h+.08*atr,downBreak=prev.c>=l&&p.c<l-.08*atr;
  const upRetest=history.some(b=>b.c>h+.08*atr)&&p.l<=h+.12*atr&&p.c>h+.05*atr;
  const downRetest=history.some(b=>b.c<l-.08*atr)&&p.h>=l-.12*atr&&p.c<l-.05*atr;
  if(hd===1&&x.regime!=='trend_down'&&body>=.2*atr&&(upBreak||upRetest)){side=1;setup=upBreak?'structure_bos':'structure_retest';level=Math.min(p.l,h);}
  if(hd===-1&&x.regime!=='trend_up'&&body<=-.2*atr&&(downBreak||downRetest)){side=-1;setup=downBreak?'structure_bos':'structure_retest';level=Math.max(p.h,l);}
  if(s.signal==='compression'&&Math.max(...prior.slice(-8).map(b=>b.h))-Math.min(...prior.slice(-8).map(b=>b.l))>5*atr)side=0;
 }else{
  if(!['range','mixed'].includes(x.regime))return no('structure_range_required');
  if(hd!==-1&&p.l<l-.05*atr&&p.c>l+.05*atr&&body>0){side=1;setup='structure_sweep';level=p.l;}
  if(hd!==1&&p.h>h+.05*atr&&p.c<h-.05*atr&&body<0){if(side)return no('structure_ambiguous_sweep');side=-1;setup='structure_sweep';level=p.h;}
  if(s.params.side&&side!==s.params.side)side=0;
  if(s.signal==='rsi'&&side&&(side===1?x.rsi>48:x.rsi<52))side=0;
 }
 if(!side)return no('structure_no_setup');
 const loc=side===1?(p.c-p.l)/span:(p.h-p.c)/span;
 if(loc<.60)return no('structure_close_location');
 const original=Math.max(.5,s.risk.stopATR*atr),stop=Math.max(.5,.75*original,side*(p.c-level)+.12*atr);
 if(stop>original)return no('structure_stop_too_wide');
 const target=setup==='structure_sweep'?Math.min(1.5*stop,side===1?h-p.c:p.c-l):1.8*stop;
 if(target<1.15*stop||cost>target*.20)return no('structure_cost_reward');
 return {side,setup,stop,target,score:.7,diagnostics:{...diagnostics,level,target,stop}};
}
