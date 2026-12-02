// Experimental paper only. Scores describe evidence, not calibrated probabilities.
export const ADAPTIVE_POLICY=Object.freeze({version:'adaptive_v2_candidate',maxOpen:3,maxSameSide:2,maxRiskFraction:.003,dailyLossFraction:.01,drawdownFraction:.03,learningMin:20});
const trend=x=>x.regime==='trend_up'?1:x.regime==='trend_down'?-1:0;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
// Preregistered experimental thresholds, not optimized or financially validated.
// Preserve the original signal families and never increase portfolio risk.
const baseline=Object.freeze({spread:.35,displacement:.45,body:.20,location:.60,cost:.22,reward:1.65,rangeReward:1.35,band:1.6,sweep:.08});
export const ENTRY_CANDIDATES=Object.freeze({
 'TR-01':Object.freeze({body:.20,location:.60,displacement:.30,pullOnly:true,structure:true,reward:2.2}),
 'TR-02':Object.freeze({body:.20,location:.60,displacement:.35,pullOnly:true,structure:true,reward:2}),
 'TR-03':Object.freeze({body:.20,location:.60,displacement:.30,pullOnly:true,structure:true,reward:2}),
 'TR-04':Object.freeze({body:.25,location:.65}),
 'MR-01':Object.freeze({band:1.8,cost:.18}),
 'MR-02':Object.freeze({band:1.7,cost:.18}),
 'MR-03':Object.freeze({band:1.8,cost:.18,rsiTurn:true,rangeReward:2}),
 'BO-06':Object.freeze({displacement:.35,cost:.20,retest:true,compression:true,reward:2.2}),
 'FB-01':Object.freeze({sweep:.08,cost:.22}),
 'FB-02':Object.freeze({sweep:.08,cost:.22}),
 'FB-03':Object.freeze({sweep:.12,cost:.18}),
 'SC-01':Object.freeze({spread:.20,displacement:.30,body:.15,location:.60,cost:.18,pullOnly:true,structure:true,reward:2}),
 'SC-02':Object.freeze({spread:.20,displacement:.25,cost:.15,band:1.8}),
 'SC-03':Object.freeze({spread:.20,displacement:.25,cost:.15,sweep:.12})
});
export function entryThresholds(id){return {...baseline,...ENTRY_CANDIDATES[id]};}
export function adaptiveEntry(s,x,bars,higher,quote,cost){
 const cfg=entryThresholds(s.id);
 const p=x.p,span=p.h-p.l,body=p.c-p.o,atr=x.atr,ratio=atr/x.baseATR,dir=trend(x),hd=higher?trend(higher):0;
 const d={regime:x.regime,atr,ratio,rsi:x.rsi,spread:quote.ask-quote.bid,cost,contextDirection:hd,signalDirection:dir};
 const no=reason=>({side:0,reason,diagnostics:d});
 if(![span,atr,ratio,cost,quote.bid,quote.ask,x.rsi].every(Number.isFinite)||span<=0||atr<=0||cost<0||quote.ask<quote.bid||ratio>2||span>2.2*atr)return no('adaptive_volatility');
 if(quote.ask-quote.bid>cfg.spread*atr)return no('adaptive_spread');
 if(Math.abs((quote.bid+quote.ask)/2-p.c)>cfg.displacement*atr)return no('adaptive_displaced');
 let side=0,setup='',structuralStop=0;
 if(bars.length<7)return no('adaptive_insufficient_history');
 const recent=bars.slice(-7,-1),h=Math.max(...recent.map(b=>b.h)),l=Math.min(...recent.map(b=>b.l));
 const location=k=>k===1?(p.c-p.l)/span:(p.h-p.c)/span;
 if(['pullback','mtf'].includes(s.signal)){
  if(!dir||hd!==dir)return no('adaptive_trend_context');
  const pull=dir===1?p.l<=x.prevFast+.15*atr&&p.c>x.prevFast:p.h>=x.prevFast-.15*atr&&p.c<x.prevFast;
  const momentum=dir===1?p.c>h+.03*atr:p.c<l-.03*atr;
  if(cfg.structure){const prev=recent.at(-1),anchor=recent.slice(0,-1);const swing=dir===1?Math.min(...anchor.map(b=>b.l)):Math.max(...anchor.map(b=>b.h));const reclaim=dir===1?prev.c<=x.prevFast+.25*atr&&p.c>prev.h&&p.l>=swing-.10*atr:prev.c>=x.prevFast-.25*atr&&p.c<prev.l&&p.h<=swing+.10*atr;if(!reclaim)return no('adaptive_pullback_structure');}
  if(dir*body>=cfg.body*atr&&location(dir)>=cfg.location&&(pull||(!cfg.pullOnly&&momentum))&&(dir===1?x.rsi<78:x.rsi>22)){side=dir;setup=pull?'trend_pullback':'trend_continuation';structuralStop=side===1?p.c-p.l:p.h-p.c;}
 }else if(['bollinger','rsi','failed'].includes(s.signal)){
  if(!['range','mixed'].includes(x.regime)||hd!==0)return no('adaptive_range_context');
  const lower=x.avg-cfg.band*x.std,upper=x.avg+cfg.band*x.std;
  if(s.signal==='failed'){
   side=p.l<l&&p.c>l+cfg.sweep*atr&&body>0?1:p.h>h&&p.c<h-cfg.sweep*atr&&body<0?-1:0;setup='range_sweep';
  }else{
   side=p.l<lower&&p.c>lower&&p.c<x.avg&&body>0?1:p.h>upper&&p.c<upper&&p.c>x.avg&&body<0?-1:0;setup='range_reentry';
   if(s.signal==='rsi'&&side&&(side===1?x.rsi>48:x.rsi<52))side=0;
   if(cfg.rsiTurn&&side){const closes=bars.slice(-16,-1).map(b=>b.c),changes=closes.slice(1).map((v,i)=>v-closes[i]);const gains=changes.reduce((n,v)=>n+Math.max(0,v),0),losses=changes.reduce((n,v)=>n+Math.max(0,-v),0),priorRsi=gains+losses?100*gains/(gains+losses):50;if(side===1?priorRsi>35||x.rsi<=priorRsi:priorRsi<65||x.rsi>=priorRsi)side=0;}
  }
  if(s.params.side&&side!==s.params.side)side=0;
  if(side)structuralStop=side===1?p.c-p.l:p.h-p.c;
 }else if(s.signal==='compression'){
  const prev=recent.slice(0,-1),hh=Math.max(...prev.map(b=>b.h)),ll=Math.min(...prev.map(b=>b.l)),last=recent.at(-1);
  if(hh-ll>4*atr)return no('adaptive_no_compression');
  if(cfg.compression){const older=bars.slice(-13,-7);if(older.length!==6)return no('adaptive_insufficient_history');const oldSpan=Math.max(...older.map(b=>b.h))-Math.min(...older.map(b=>b.l));if(hh-ll>oldSpan*.8||hh-ll>2.5*atr)return no('adaptive_no_relative_compression');}
  side=last.c<=hh&&p.c>hh+.08*atr&&body>.25*atr?1:last.c>=ll&&p.c<ll-.08*atr&&body<-.25*atr?-1:0;
  if(cfg.retest){
   const box=recent.slice(0,-1),top=Math.max(...box.map(b=>b.h)),bottom=Math.min(...box.map(b=>b.l));
   side=last.c>top+.08*atr&&p.l<=top+.15*atr&&p.c>top+.03*atr&&body>0?1:last.c<bottom-.08*atr&&p.h>=bottom-.15*atr&&p.c<bottom-.03*atr&&body<0?-1:0;
  }
  if(side&&hd===-side)side=0;
  setup='volatility_breakout';if(side)structuralStop=side===1?p.c-p.l:p.h-p.c;
 }
 if(!side)return no('adaptive_no_setup');
 const originalStop=Math.max(.5,s.risk.stopATR*atr);
 // Price structural distance from actual executable entry, not the signal close.
 const adverseEntry=Math.max(0,side*((side===1?quote.ask:quote.bid)-p.c));
 const stop=Math.max(.5,.75*originalStop,structuralStop+adverseEntry+.12*atr);
 if(stop>originalStop)return no('adaptive_structural_risk');
 const directional=['trend_pullback','trend_continuation','volatility_breakout'].includes(setup);
 const target=directional?stop*cfg.reward:Math.min(stop*cfg.rangeReward,Math.abs(x.avg-p.c));
 if(target<stop*1.1||cost>target*cfg.cost||target<=cost)return no('adaptive_cost_reward');
 const score=clamp(.5+.18*Math.min(1,Math.abs(body)/atr)+.12*location(side)+.10*(1-cost/target)+.10*(hd===side?1:0),0,1);
 return {side,setup,stop,target,score,diagnostics:{...d,target,stop,score}};
}
export function adaptiveLearning(l,regime){
 const a=l.adaptiveStats?.[regime];
 if(!a||a.n<ADAPTIVE_POLICY.learningMin)return {scale:.65,sample:a?.n??0,status:'exploration_unvalidated'};
 const meanR=a.sumR/a.n,pf=a.lossR>0?a.winR/a.lossR:null;
 // No upward risk escalation; only dampen or pause on prospective realized losses.
 if(meanR<-.15&&a.n>=40)return {scale:0,sample:a.n,meanR,pf,status:'negative_forward_expectancy'};
 return {scale:meanR>0&&pf!==null&&pf>=1.2?1:.4,sample:a.n,meanR,pf,status:'forward_observed'};
}
export function recordAdaptive(l,p,net){
 const risk=p.initialRiskUsd;
 if(!p.adaptive||!Number.isFinite(risk)||risk<=0||!Number.isFinite(net))return;
 const stats=l.adaptiveStats??={},a=stats[p.entryRegime]??={n:0,sumR:0,winR:0,lossR:0};
 const r=net/risk;a.n++;a.sumR+=r;if(r>0)a.winR+=r;else a.lossR-=r;
}
export function adaptivePortfolio(state,q,costs){
 const p=state.adaptivePortfolio??={day:Math.floor(q.at/86400000),peak:state.capital*state.legs.length,dayStart:state.capital*state.legs.length,halted:false,dayHalted:false};
 const equity=state.legs.reduce((sum,l)=>{const x=l.position;if(!x)return sum+state.capital+l.realized;const mark=x.side===1?q.bid-costs.slippagePerSide:q.ask+costs.slippagePerSide;return sum+state.capital+l.realized+((mark-x.entry)*x.side-2*costs.commissionPerSide)*x.ounces;},0);
 const day=Math.floor(q.at/86400000);
 if(day!==p.day){p.day=day;p.dayStart=equity;p.dayHalted=false;}
 p.peak=Math.max(p.peak,equity);p.equity=equity;
 if(equity<=p.peak*(1-ADAPTIVE_POLICY.drawdownFraction))p.halted=true;
 if(equity<=p.dayStart*(1-ADAPTIVE_POLICY.dailyLossFraction))p.dayHalted=true;
 return p;
}
export function adaptiveCapacity(state,side,entry,stop,cost,requested){
 const p=state.adaptivePortfolio,positions=state.legs.filter(l=>l.position).map(l=>l.position);
 if(!p||p.halted||p.dayHalted||!Number.isFinite(p.equity)||p.equity<=0)return {budget:0,reason:'adaptive_portfolio_halted'};
 if(positions.length>=ADAPTIVE_POLICY.maxOpen||positions.filter(x=>x.side===side).length>=ADAPTIVE_POLICY.maxSameSide)return {budget:0,reason:'adaptive_correlation_limit'};
 // Do not hold offsetting gold exposures simultaneously.
 if(positions.some(x=>x.side!==side))return {budget:0,reason:'adaptive_opposing_exposure'};
 const openRisk=positions.reduce((n,x)=>n+(x.stopUsdPerOz+(x.entryCost??cost))*x.ounces,0);
 const budget=Math.min(requested,p.equity*ADAPTIVE_POLICY.maxRiskFraction-openRisk);
 return {budget:Math.max(0,budget),reason:budget>0?'adaptive_allowed':'adaptive_risk_budget'};
}
export function adaptiveExit(position,mark,at,fee,closedBar){
 if(!position.adaptive||![mark,at,fee,position.mfe].every(Number.isFinite)||fee<0)return null;
 const {side,entry,openedAt,stopUsdPerOz:R}=position,net=side*(mark-entry)-fee,best=position.mfe-fee,tf=position.adaptive.tf,elapsed=at-openedAt;
 const trendTrade=position.adaptive.setup.startsWith('trend')||position.adaptive.setup==='volatility_breakout';
 const confirmed=closedBar&&closedBar.t>=openedAt&&closedBar.t+tf*60000<=at&&side*(closedBar.c-closedBar.o)<0&&side*(closedBar.c-entry)<0;
 if(confirmed&&elapsed>=tf*60000&&best<.15*R&&net<=-(trendTrade?.5:.4)*R)return 'adaptive_invalidation';
 if(elapsed>=2*tf*60000&&best<.15*R&&net<=-.30*R)return 'adaptive_no_progress';
 // Protect only meaningful gains; do not turn every small favorable tick into a stop.
 if(best>=(trendTrade?1.0:.75)*R&&net<=Math.max(.15*R,best-(trendTrade?.75:.5)*R))return 'adaptive_profit_reversal';
 return null;
}
