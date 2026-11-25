// Bid OHLC and actual bid/ask only; no future bars, simulated fills or external substitutes.
const no=(reason,diagnostics)=>({side:0,reason,diagnostics});
export function microSignal(s,bars,x,higher,bid,ask,cost){
 const p=x.p,prev=bars.at(-2),prior=bars.slice(-6,-1),span=p.h-p.l,body=p.c-p.o;
 const h=Math.max(...prior.map(b=>b.h)),l=Math.min(...prior.map(b=>b.l));
 const diagnostics={regime:x.regime,atr:x.atr,rsi:x.rsi,spread:ask-bid,cost,bodyATR:body/x.atr,emaSlopeATR:(x.fast-x.prevFast)/x.atr,high:h,low:l,close:p.c};
 if(![span,body,x.atr,x.baseATR,cost,bid,ask].every(Number.isFinite)||span<=0||x.atr<=0||x.baseATR<=0)return no('micro_invalid_range',diagnostics);
 if(span>2.2*x.atr||x.atr/x.baseATR>2.2)return no('micro_shock',diagnostics);
 if(ask-bid>.35*x.atr)return no('micro_spread_high',diagnostics);
 let side=0,kind='';
 if(s.signal==='pullback'){
  const dir=x.fast>x.slow&&x.fast>x.prevFast?1:x.fast<x.slow&&x.fast<x.prevFast?-1:0;
  const directional=dir!==0&&dir*body>=.25*x.atr&&dir*(p.c-prev.c)>0&&Math.abs(body)/span>=.35;
  const loc=dir===1?(p.c-p.l)/span:(p.h-p.c)/span;
  const breaks=dir===1?p.c>Math.max(...prior.slice(-3).map(b=>b.h))+.03*x.atr:p.c<Math.min(...prior.slice(-3).map(b=>b.l))-.03*x.atr;
  const pull=dir===1?p.l<=x.prevFast&&p.c>x.prevFast:p.h>=x.prevFast&&p.c<x.prevFast;
  diagnostics.direction=dir;diagnostics.higherDirection=higher?Math.sign(higher.fast-higher.slow):null;
  if(s.id==='SC-01'&&(!higher||Math.sign(higher.fast-higher.slow)!==dir))return no('micro_context_not_aligned',diagnostics);
  if(directional&&loc>=.60&&(pull||breaks)){side=dir;kind=pull?'pullback':'momentum_breakout';}
 }else if(s.signal==='bollinger'){
  if(['range','mixed'].includes(x.regime)&&x.std>0){
   const lower=x.avg-1.5*x.std,upper=x.avg+1.5*x.std;
   diagnostics.lower=lower;diagnostics.upper=upper;
   side=p.l<lower&&p.c>lower&&p.c<x.avg&&body>0?1:p.h>upper&&p.c<upper&&p.c>x.avg&&body<0?-1:0;kind='range_reentry';
  }
 }else if(s.signal==='failed'){
  if(['range','mixed'].includes(x.regime)){side=p.l<l&&p.c>l+.05*x.atr&&body>0?1:p.h>h&&p.c<h-.05*x.atr&&body<0?-1:0;kind='failed_breakout';}
 }
 if(!side)return no('micro_no_setup',diagnostics);
 // Reject a stale or chased quote rather than manufacture an entry at bar close.
 if(Math.abs(bid-p.c)>.45*x.atr)return no('micro_entry_displaced',diagnostics);
 const stop=Math.max(.5,s.risk.stopATR*x.atr),target=stop*(x.regime==='range'?1.0:x.regime==='mixed'?1.15:1.4);
 // All-in cost must fit inside expected movement; no artificial widening to pass a gate.
 if(cost>target/3)return no('micro_cost_gate',{...diagnostics,target,stop});
 return {side,kind,stop,target,diagnostics:{...diagnostics,target,stop}};
}
