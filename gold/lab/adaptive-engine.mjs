import {enabled,costAllowed,rangeContextAllowed,compressionRetest} from './session-audit.mjs';
// Experimental paper only. Scores describe evidence, not calibrated probabilities.
export const ADAPTIVE_POLICY=Object.freeze({version:'adaptive_v1',maxOpen:3,maxSameSide:2,maxRiskFraction:.003,dailyLossFraction:.01,drawdownFraction:.03,learningMin:20});
const trend=x=>x.regime==='trend_up'?1:x.regime==='trend_down'?-1:0;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function adaptiveEntry(s,x,bars,higher,quote,cost,arm=null){
 const p=x.p,span=p.h-p.l,body=p.c-p.o,atr=x.atr,ratio=atr/x.baseATR,dir=trend(x),hd=higher?trend(higher):0;
 const d={regime:x.regime,atr,ratio,rsi:x.rsi,spread:quote.ask-quote.bid,cost,contextDirection:hd,signalDirection:dir};
 if(arm){d.displacementATR=Math.abs(quote.bid-p.c)/atr;d.barAgeMs=quote.at-(p.t+s.tf*60000);}
 const no=reason=>({side:0,reason,diagnostics:d});
 if(![span,atr,ratio,cost,quote.bid,quote.ask,x.rsi].every(Number.isFinite)||span<=0||atr<=0||ratio>2||span>2.2*atr)return no('adaptive_volatility');
 if(quote.ask-quote.bid>.35*atr)return no('adaptive_spread');
 if(Math.abs(quote.bid-p.c)>.45*atr)return no('adaptive_displaced');
 let side=0,setup='',structuralStop=0;
 const recent=bars.slice(-7,-1),h=Math.max(...recent.map(b=>b.h)),l=Math.min(...recent.map(b=>b.l));
 const location=k=>k===1?(p.c-p.l)/span:(p.h-p.c)/span;
 if(['pullback','mtf'].includes(s.signal)){
  if(!dir||hd!==dir)return no('adaptive_trend_context');
  const pull=dir===1?p.l<=x.prevFast+.15*atr&&p.c>x.prevFast:p.h>=x.prevFast-.15*atr&&p.c<x.prevFast;
  const momentum=dir===1?p.c>h+.03*atr:p.c<l-.03*atr;
  if(dir*body>=.20*atr&&location(dir)>=.60&&(pull||momentum)&&(dir===1?x.rsi<78:x.rsi>22)){side=dir;setup=pull?'trend_pullback':'trend_continuation';structuralStop=side===1?p.c-p.l:p.h-p.c;}
 }else if(['bollinger','rsi','failed'].includes(s.signal)){
  const weakRange=enabled(arm,'range')&&rangeContextAllowed(s,x,higher);
  if(!['range','mixed'].includes(x.regime)||hd!==0&&!weakRange)return no('adaptive_range_context');
  const lower=x.avg-1.6*x.std,upper=x.avg+1.6*x.std;
  if(s.signal==='failed'){
   side=p.l<l&&p.c>l+.08*atr&&body>0?1:p.h>h&&p.c<h-.08*atr&&body<0?-1:0;setup='range_sweep';
  }else{
   side=p.l<lower&&p.c>lower&&p.c<x.avg&&body>0?1:p.h>upper&&p.c<upper&&p.c>x.avg&&body<0?-1:0;setup='range_reentry';
   if(s.signal==='rsi'&&side&&(side===1?x.rsi>48:x.rsi<52))side=0;
  }
  if(s.params.side&&side!==s.params.side)side=0;
  if(weakRange&&side&&!rangeContextAllowed(s,x,higher,side))return no('audit_range_opposing_context');
  if(side)structuralStop=side===1?p.c-p.l:p.h-p.c;
 }else if(s.signal==='compression'){
  const prev=recent.slice(0,-1),hh=Math.max(...prev.map(b=>b.h)),ll=Math.min(...prev.map(b=>b.l)),last=recent.at(-1);
  if(enabled(arm,'breakout')&&s.id==='BO-06'){
   side=compressionRetest(bars,x,hd);if(!side)return no('audit_breakout_retest');
  }else{
   if(hh-ll>4*atr)return no('adaptive_no_compression');
   side=last.c<=hh&&p.c>hh+.08*atr&&body>.25*atr?1:last.c>=ll&&p.c<ll-.08*atr&&body<-.25*atr?-1:0;
  }
  if(side&&hd===-side)side=0;
  setup='volatility_breakout';if(side)structuralStop=side===1?p.c-p.l:p.h-p.c;
 }
 if(!side)return no('adaptive_no_setup');
 const originalStop=Math.max(.5,s.risk.stopATR*atr);
 const stop=Math.max(.5,.75*originalStop,structuralStop+.12*atr);
 if(stop>originalStop)return no('adaptive_structural_risk');
 const directional=['trend_pullback','trend_continuation','volatility_breakout'].includes(setup);
 const target=directional?stop*1.65:Math.min(stop*1.35,Math.abs(x.avg-p.c));
 if(target<stop*1.1||cost>target*.22||target<=cost)return no('adaptive_cost_reward');
 if(enabled(arm,'cost')&&!costAllowed(s,cost,target))return no('audit_configured_cost_cap');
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
