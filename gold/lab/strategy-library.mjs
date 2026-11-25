import {microSignal} from './micro-signal.mjs';
import {knownClosureBetween} from './history-continuity.mjs';
// Research-only strategy registry. No execution or broker order capability.
const M=60000;
const desk=(zone,start,end)=>({zone,start,end});
export const DESKS=Object.freeze({
 ASIA:desk('Asia/Tokyo',9*60,16*60),CHINA:desk('Asia/Shanghai',9*60,15*60),
 MIDDLE_EAST:desk('Asia/Dubai',9*60,15*60),EUROPE:desk('Europe/London',8*60,16*60+30),
 US:desk('America/New_York',8*60,13*60),US_LATE:desk('America/New_York',13*60,16*60),
 GLOBAL:null
});
const f=(id,family,title,tf,deskId,signal,params={},risk={})=>Object.freeze({
 id,version:1,family,title,tf,desk:deskId,signal,params:Object.freeze(params),
 risk:Object.freeze({riskPct:.15,stopATR:1.25,targetR:1.5,holdMin:30,maxCostFraction:.2,...risk}),
 status:'research_only',autoEligible:false,liveEligible:false
});
const variants=[
 f('TR-01','TR','Global Quick Trend',5,'GLOBAL','pullback',{}, {targetR:.8}),
 f('TR-02','TR','Asia Trend',5,'ASIA','pullback',{}, {targetR:.8}),
 f('TR-03','TR','US Late Trend',5,'US_LATE','pullback',{}, {targetR:.8}),
 f('TR-04','TR','Multi-timeframe continuation',15,'GLOBAL','mtf',{}, {targetR:2,holdMin:120}),
 f('MR-01','MR','US Bollinger Re-entry',5,'US','bollinger',{}, {targetR:.8}),
 f('MR-02','MR','Asia Range Re-entry',5,'ASIA','bollinger',{}, {targetR:.8}),
 f('MR-03','MR','RSI exhaustion',5,'GLOBAL','rsi',{low:25,high:75},{targetR:1}),
 f('MR-04','MR','Futures VWAP reversion',5,'US','vwap',{}, {targetR:1}),
 ...[['BO-01','Tokyo opening range', 'ASIA',15],['BO-02','Shanghai opening range','CHINA',30],['BO-03','London opening range','EUROPE',30],['BO-04','New York opening range','US',30],['BO-05','Dubai opening range','MIDDLE_EAST',30]].map(([id,title,d,openingMin])=>f(id,'BO',title,5,d,'orb',{openingMin},{targetR:1.8,holdMin:60})),
 f('BO-06','BO','Global compression breakout',5,'GLOBAL','compression',{}, {targetR:1.8,holdMin:60}),
 f('FB-01','FB','Global failed breakout',5,'GLOBAL','failed',{}, {targetR:.8}),
 f('FB-02','FB','Asia low rejection',5,'ASIA','failed',{side:1},{targetR:1}),
 f('FB-03','FB','US high rejection',5,'US','failed',{side:-1},{targetR:1}),
 f('EV-01','EV','Post CPI / PCE continuation',5,'US','event',{types:['CPI','PCE'],reaction:'continuation'},{riskPct:.10,targetR:1.5,holdMin:45}),
 f('EV-02','EV','Post NFP continuation',5,'US','event',{types:['NFP'],reaction:'continuation'},{riskPct:.10,targetR:1.5,holdMin:45}),
 f('EV-03','EV','FOMC reaction reversal',5,'US_LATE','event',{types:['FOMC'],reaction:'reversal'},{riskPct:.10,targetR:1.5,holdMin:45}),
 f('SC-01','SC','Cost-adjusted micro pullback',1,'GLOBAL','pullback',{}, {riskPct:.10,stopATR:1,targetR:.8,holdMin:8,maxCostFraction:.15}),
 f('SC-02','SC','Micro range re-entry',1,'GLOBAL','bollinger',{}, {riskPct:.10,stopATR:1,targetR:.8,holdMin:8,maxCostFraction:.15}),
 f('SC-03','SC','Micro failed breakout',1,'US_LATE','failed',{}, {riskPct:.10,stopATR:1,targetR:1,holdMin:8,maxCostFraction:.15}),
 f('SW-01','SW','ATR trend runner',15,'GLOBAL','mtf',{}, {riskPct:.20,stopATR:2,targetR:3,holdMin:240,trailATR:2}),
 f('SW-02','SW','Donchian swing',60,'GLOBAL','donchian',{lookback:20},{riskPct:.20,stopATR:2,targetR:3,holdMin:720,trailATR:2}),
 f('SW-03','SW','H4 momentum',60,'GLOBAL','mtf',{}, {riskPct:.20,stopATR:2,targetR:3,holdMin:720,trailATR:2}),
 f('IM-01','IM','Dollar and yield confirmation',15,'GLOBAL','intermarket',{kind:'usd_yield'},{targetR:2,holdMin:120}),
 f('IM-02','IM','Gold silver confirmation',15,'GLOBAL','intermarket',{kind:'silver'},{targetR:2,holdMin:120}),
 f('IM-03','IM','COMEX futures confirmation',5,'US','intermarket',{kind:'futures'},{targetR:1.5,holdMin:60})
];
export const STRATEGIES=Object.freeze(variants);
const no=(reason,extra={})=>({side:0,reason,...extra});
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const ema=(a,n)=>a.reduce((p,x)=>p===null?x:p+(x-p)*2/(n+1),null);
const sd=a=>Math.sqrt(mean(a.map(x=>(x-mean(a))**2)));
const local=(at,zone)=>{
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',weekday:'short'}).formatToParts(new Date(at)).map(x=>[x.type,x.value]));
 return {date:p.year+'-'+p.month+'-'+p.day,minute:+p.hour*60+ +p.minute,weekday:p.weekday};
};
function inDesk(at,d){
 if(!d)return true;const t=local(at,d.zone);return t.weekday!=='Sat'&&t.weekday!=='Sun'&&t.minute>=d.start&&t.minute<d.end;
}
export function validBars(bars,tf,at,min=60,calendar=false){
 if(!Array.isArray(bars)||bars.length<min)return false;
 const step=tf*M;
 return bars.every((b,i)=>[b.t,b.o,b.h,b.l,b.c].every(Number.isFinite)&&b.t%step===0&&b.t+step<=at&&b.l>0&&b.h>=Math.max(b.o,b.c,b.l)&&b.l<=Math.min(b.o,b.c)&&(!i||b.t>bars[i-1].t))&&
 (at-(bars.at(-1).t+step)<=step||calendar&&knownClosureBetween(bars.at(-1).t+step,Math.floor(at/step)*step,step))&&bars.slice(-21).every((b,i,a)=>!i||b.t-a[i-1].t===step||calendar&&knownClosureBetween(a[i-1].t+step,b.t,step));
}
export function features(bars){
 const c=bars.map(b=>b.c),p=bars.at(-1),prior=bars.slice(-21,-1),tr=bars.slice(1).map((b,i)=>Math.max(b.h-b.l,Math.abs(b.h-bars[i].c),Math.abs(b.l-bars[i].c)));
 const atr=tr.slice(-14).reduce((s,x)=>s+x,0)/14,baseATR=mean(tr.slice(-50,-14));
 const fast=ema(c,20),slow=ema(c,50),prevFast=ema(c.slice(0,-1),20);
 const diffs=c.slice(1).map((x,i)=>x-c[i]).slice(-14),g=mean(diffs.map(x=>Math.max(x,0))),l=mean(diffs.map(x=>Math.max(-x,0)));
 const rsi=g+l===0?50:100*g/(g+l),avg=mean(prior.map(x=>x.c)),std=sd(prior.map(x=>x.c));
 const up=fast>slow,trend=Math.abs(fast-slow)>.5*atr&&Math.sign(fast-slow)===Math.sign(fast-prevFast),range=Math.abs(fast-slow)<=.5*atr&&Math.abs(fast-prevFast)<=.12*atr;
 return {p,prior,atr,baseATR,fast,slow,prevFast,rsi,avg,std,up,regime:atr<=0?'invalid':atr>2.5*baseATR?'shock':trend?(up?'trend_up':'trend_down'):range?'range':'mixed'};
}
const trendSide=x=>x.regime==='trend_up'?1:x.regime==='trend_down'?-1:0;
// Uses only the last closed bar and already calculated features; no future ticks.
export function qualityConfirmation(family,x,side,cost,target){
 const p=x.p,span=p.h-p.l,body=side*(p.c-p.o);
 if(![span,body,x.atr,x.baseATR,cost,target].every(Number.isFinite)||span<=0||x.atr<=0||x.baseATR<=0||target<=0||cost<0||![1,-1].includes(side))return false;
 if(cost/target>.12||x.atr/x.baseATR>1.8||span>1.8*x.atr||body<=0||body/span<.35)return false;
 const closeLocation=side===1?(p.c-p.l)/span:(p.h-p.c)/span;
 if(closeLocation<.65)return false;
 if(['TR','BO'].includes(family))return (side===1?x.rsi>=52&&x.rsi<=72:x.rsi>=28&&x.rsi<=48);
 return true;
}
export function microTrendConfirmation(bars,side){
 if(!Array.isArray(bars)||bars.length<60||![1,-1].includes(side))return false;
 const c=bars.map(b=>b.c),p=bars.at(-1),prev=bars.at(-2),x=features(bars);
 const e9=ema(c,9),e21=ema(c,21),prior9=ema(c.slice(0,-1),9);
 const macd=c.map((_,i)=>ema(c.slice(0,i+1),12)-ema(c.slice(0,i+1),26)),hist=macd.at(-1)-ema(macd,9);
 const span=p.h-p.l;
 return span>0&&span<=2*x.atr&&side*(e9-e21)>0&&side*(e9-prior9)>0&&side*hist>0&&side*(p.c-p.o)>0&&side*(p.c-prev.c)>0&&Math.abs(p.c-p.o)/span>=.45&&(side===1?x.rsi>=52&&x.rsi<=72:x.rsi>=28&&x.rsi<=48);
}
const pull=x=>trendSide(x)===1&&x.p.l<=x.prevFast&&x.p.c>x.prevFast&&x.p.c>x.p.o?1:trendSide(x)===-1&&x.p.h>=x.prevFast&&x.p.c<x.prevFast&&x.p.c<x.p.o?-1:0;
const evidence=(v,at,maxAge)=>v&&Number.isFinite(v.observedAt)&&Number.isFinite(v.knownAt)&&v.observedAt<=v.knownAt&&v.knownAt<=at&&at-v.observedAt<=maxAge&&v.verified===true;
export function evaluate(id,input){return evaluateCore(id,input,false);}
// Explicitly hypothetical price-only research; never used in production Auto.
export function evaluatePriceOnly(id,input,definition=null){return evaluateCore(id,input,true,definition); }
function evaluateCore(id,input,priceOnly,definition=null){
 const s=definition||STRATEGIES.find(x=>x.id===id);if(!s)throw new RangeError('unknown strategy');
 const {at,bid,ask,quoteAt,bars,context={},riskState={}}=input||{};
 if(![at,bid,ask,quoteAt].every(Number.isFinite)||bid<=0||ask<bid||quoteAt>at||at-quoteAt>15000)return no('stale_or_invalid_quote');
 let effectiveHold=s.risk.holdMin;
 if(priceOnly){
  if(['event','intermarket','vwap'].includes(s.signal)&&!(s.id==='IM-02'&&s.externalSilver===true&&evidence(context.intermarket,at,5*M)&&context.intermarket.kind==='silver'&&context.intermarket.aligned===true))return no('external_evidence_unavailable');
  // Conservative analytical hours only; not a verified broker calendar.
  for(let t=at;t<=at+effectiveHold*M;t+=M){const d=new Date(t),h=d.getUTCHours();if(d.getUTCDay()===0||d.getUTCDay()===6||(h>=21&&h<23)){
   // Swing paper candidate: shorten only, exit before the existing analytical closure.
   if(s.sessionAwareHold===true&&context.historyCalendar===true&&s.family==='SW'){effectiveHold=Math.min(effectiveHold,Math.floor((t-at)/M)-5);if(effectiveHold<s.tf)return no('analytical_hours');break;}return no('analytical_hours');}}
 }else{
  if(!evidence(context.market,at,60000)||context.market.open!==true||context.market.rollover!==false||context.market.holidayUnverified!==false)return no('market_calendar_unverified_or_closed');
  if(!evidence(context.calendar,at,15*M)||!Number.isFinite(context.calendar.coverageUntil)||context.calendar.coverageUntil<at+s.risk.holdMin*M||typeof context.calendar.blackout!=='boolean')return no('macro_calendar_unverified');
  if(context.calendar.blackout===true&&s.family!=='EV')return no('macro_blackout');
 }
 if(!inDesk(at,DESKS[s.desk]))return no('outside_desk');
 if(riskState.allowed!==true)return no('portfolio_risk_unverified_or_blocked');
 const continuity=priceOnly&&context.historyCalendar===true;
 if(!validBars(bars,s.tf,at,60,continuity))return no('warmup_or_bar_gap');
 const x=features(bars);if(x.regime==='shock'||x.regime==='invalid')return no('volatility_shock',{regime:x.regime});
 const stop=Math.max(.5,s.risk.stopATR*x.atr);
 const adaptive=priceOnly&&s.profile==='paper_v2';
 const multiplier=adaptive?(x.regime==='range'?.8:x.regime==='mixed'?.9:['trend_up','trend_down'].includes(x.regime)&&['TR','SW','BO'].includes(s.family)?1.2:1):1;
 const volatility=x.baseATR>0?x.atr/x.baseATR:Infinity;
 const riskPct=adaptive&&!s.fixedRisk?s.risk.riskPct*(volatility>1.8?.5:volatility>1.3?.75:x.regime==='range'?.7:x.regime==='mixed'?.8:1):s.risk.riskPct;
 const target=stop*s.risk.targetR*multiplier;
 const slippage=context.costs?.slippagePerSide,commission=context.costs?.commissionPerSide;
 if(![slippage,commission].every(v=>Number.isFinite(v)&&v>=0))return no('costs_unverified');
 const cost=ask-bid+2*(slippage+commission);
 if(priceOnly&&s.microEntry===true){
  if(s.id==='SC-01'&&!validBars(context.microHigherBars,5,at,60,continuity))return no('micro_m5_unavailable');
  const higher=s.id==='SC-01'?features(context.microHigherBars):null,m=microSignal(s,bars,x,higher,bid,ask,cost);
  if(!m.side)return no(m.reason,{regime:x.regime,diagnostics:m.diagnostics});
  return {side:m.side,reason:'research_signal',strategy:s.id,version:s.version,regime:x.regime,setup:m.kind,diagnostics:m.diagnostics,entryATR:x.atr,stopUsdPerOz:m.stop,targetUsdPerOz:m.target,estimatedCostUsdPerOz:cost,risk:{...s.risk,riskPct,holdMin:effectiveHold},signalAt:at,barAt:x.p.t};
 }
 if(cost>target*s.risk.maxCostFraction)return no('cost_gate',{regime:x.regime,cost,target});
 if(adaptive&&s.family==='SC'&&(ask-bid)>.2*x.atr)return no('spread_atr_gate',{regime:x.regime});
 let side=0;const p=x.p,hi=Math.max(...x.prior.slice(-12).map(v=>v.h)),lo=Math.min(...x.prior.slice(-12).map(v=>v.l));
 switch(s.signal){
 case 'pullback':side=pull(x);break;
 case 'mtf':{
  const tf=s.tf===60?240:60;if(!validBars(context.higherBars,tf,at,60,continuity))return no('higher_timeframe_unavailable');
  const h=features(context.higherBars);side=pull(x);if(side!==trendSide(h))side=0;break;}
 case 'bollinger':if(x.regime==='range'&&x.std>0){side=p.l<x.avg-2*x.std&&p.c>x.avg-2*x.std&&p.c<x.avg?1:p.h>x.avg+2*x.std&&p.c<x.avg+2*x.std&&p.c>x.avg?-1:0;}break;
 case 'rsi':if(x.regime==='range'){const prev=features(bars.slice(0,-1));side=prev.rsi<s.params.low&&x.rsi>=s.params.low?1:prev.rsi>s.params.high&&x.rsi<=s.params.high?-1:0;}break;
 case 'failed':if(x.regime==='range'){side=p.l<lo&&p.c>lo+.1*x.atr?1:p.h>hi&&p.c<hi-.1*x.atr?-1:0;if(s.params.side&&side!==s.params.side)side=0;}break;
 case 'compression':if(adaptive){const prior=x.prior.slice(-13,-1),h=Math.max(...prior.map(b=>b.h)),l=Math.min(...prior.map(b=>b.l)),prev=x.prior.at(-1);if(h-l<4*x.atr){side=prev.c>h+.1*x.atr&&p.l<=h+.25*x.atr&&p.c>h+.1*x.atr&&trendSide(x)===1?1:prev.c<l-.1*x.atr&&p.h>=l-.25*x.atr&&p.c<l-.1*x.atr&&trendSide(x)===-1?-1:0;}}else if(hi-lo<4*x.atr)side=p.c>hi+.1*x.atr?1:p.c<lo-.1*x.atr?-1:0;break;
 case 'donchian':side=trendSide(x)===1&&p.c>Math.max(...x.prior.map(v=>v.h))?1:trendSide(x)===-1&&p.c<Math.min(...x.prior.map(v=>v.l))?-1:0;break;
 case 'orb':{
  const d=DESKS[s.desk],t=local(at,d.zone),count=s.params.openingMin/s.tf;
  const opening=bars.filter(b=>{const v=local(b.t,d.zone);return v.date===t.date&&v.minute>=d.start&&v.minute<d.start+s.params.openingMin;});
  if(adaptive&&(t.minute<d.start+s.params.openingMin||t.minute>d.start+s.params.openingMin+90))return no('outside_opening_window');
  if(t.minute<d.start+s.params.openingMin||t.minute>d.start+s.params.openingMin+90||opening.length!==count||opening.some((b,i)=>local(b.t,d.zone).minute!==d.start+i*s.tf))return no('opening_range_unavailable');
  const h=Math.max(...opening.map(b=>b.h)),l=Math.min(...opening.map(b=>b.l));
  const prev=x.prior.at(-1);side=adaptive?(prev.c>h+.1*x.atr&&p.l<=h+.25*x.atr&&p.c>h+.1*x.atr&&trendSide(x)===1?1:prev.c<l-.1*x.atr&&p.h>=l-.25*x.atr&&p.c<l-.1*x.atr&&trendSide(x)===-1?-1:0):(p.c>h+.1*x.atr&&prev.c<=h+.1*x.atr?1:p.c<l-.1*x.atr&&prev.c>=l-.1*x.atr?-1:0);break;}
 case 'vwap':{
  const v=context.futuresVWAP;if(!evidence(v,at,5*M)||v.sourceType!=='exchange_traded_volume'||!Number.isFinite(v.value)||!Number.isFinite(v.basis)||v.basisVerified!==true)return no('futures_vwap_unavailable');
  const anchor=v.value-v.basis;if(x.regime==='range')side=p.l<anchor-1.5*x.atr&&p.c>anchor-1.5*x.atr?1:p.h>anchor+1.5*x.atr&&p.c<anchor+1.5*x.atr?-1:0;break;}
 case 'event':{
  const e=context.event;if(!evidence(e,at,45*M)||!s.params.types.includes(e.type)||!Number.isFinite(e.releasedAt)||e.releasedAt>e.observedAt||at-e.releasedAt<5*M||at-e.releasedAt>45*M||!Number.isFinite(e.prePrice)||!Number.isFinite(e.initialMove)||!Number.isFinite(e.surprise)||Math.abs(e.initialMove)<x.atr)return no('event_evidence_unavailable');
  const dir=Math.sign(e.initialMove);side=s.params.reaction==='continuation'&&Math.sign(p.c-e.prePrice)===dir&&Math.sign(p.c-p.o)===dir?dir:s.params.reaction==='reversal'&&Math.sign(p.c-e.prePrice)===-dir?-dir:0;break;}
 case 'intermarket':{
  const z=context.intermarket;if(!evidence(z,at,5*M)||z.kind!==s.params.kind||!Number.isFinite(z.primaryReturn)||!Number.isFinite(z.confirmation)||z.aligned!==true)return no('intermarket_evidence_unavailable');
  side=trendSide(x);if(Math.sign(z.primaryReturn)!==side||Math.sign(z.confirmation)!==side)side=0;break;}
 }
 if(!side)return no('no_setup',{regime:x.regime});
 if(adaptive&&s.id==='SC-01'){
  if(!validBars(context.microHigherBars,5,at,60,continuity))return no('micro_m5_unavailable');
  if(!microTrendConfirmation(bars,side)||trendSide(features(context.microHigherBars))!==side)return no('micro_trend_unconfirmed',{regime:x.regime});
 }
 if(adaptive&&s.family==='SC'&&s.id!=='SC-01'&&Math.abs(p.c-p.o)<.35*(p.h-p.l))return no('micro_reentry_unconfirmed',{regime:x.regime});
 if(priceOnly&&s.qualityFilter===true&&!qualityConfirmation(s.family,x,side,cost,target))return no('v3_quality_gate',{regime:x.regime});
 return {side,reason:'research_signal',strategy:s.id,version:s.version,regime:x.regime,stopUsdPerOz:stop,targetUsdPerOz:target,estimatedCostUsdPerOz:cost,risk:{...s.risk,riskPct,holdMin:effectiveHold},signalAt:at,barAt:p.t};
}
// Hypothetical conservative quantity, rounded down. Margin and broker lot constraints must be provided.
export function sizeResearch({equity,riskPct,stopUsdPerOz,costUsdPerOz,price,contractOz,minLots,stepLots,maxLots,availableMargin,marginPerLot,aggregateRiskRemaining}){
 const v=[equity,riskPct,stopUsdPerOz,costUsdPerOz,price,contractOz,minLots,stepLots,maxLots,availableMargin,marginPerLot,aggregateRiskRemaining];
 if(!v.every(Number.isFinite)||equity<=0||riskPct<=0||riskPct>.5||stopUsdPerOz<=0||costUsdPerOz<0||price<=0||contractOz<=0||minLots<=0||stepLots<=0||maxLots<minLots||availableMargin<0||marginPerLot<=0||aggregateRiskRemaining<=0)return {lots:0,reason:'invalid_contract_or_risk'};
 const budget=Math.min(equity*riskPct/100,aggregateRiskRemaining),perLot=(stopUsdPerOz+costUsdPerOz)*contractOz;
 const raw=Math.min(budget/perLot,availableMargin/marginPerLot,maxLots);
 const lots=Math.floor(raw/stepLots+1e-10)*stepLots;
 return lots+1e-10<minLots?{lots:0,reason:'minimum_lot_exceeds_budget'}:{lots,estimatedRisk:lots*perLot,reason:'research_size'};
}

// Exit plan for the isolated research simulator. A gap fill is at the observed quote,
// not the stop price; never retroactively fill a bar's high or low.
export function evaluateExit(position,quote,context={}){
 const {side,entry,openedAt,stopUsdPerOz,targetUsdPerOz,holdMin,trailATR,armedStop}=position||{};
 const {at,bid,ask,slippagePerSide}=quote||{};
 if(![side,entry,openedAt,stopUsdPerOz,targetUsdPerOz,holdMin,at,bid,ask,slippagePerSide].every(Number.isFinite)||![1,-1].includes(side)||entry<=0||stopUsdPerOz<=0||targetUsdPerOz<=0||holdMin<=0||at<openedAt||bid<=0||ask<bid||slippagePerSide<0)return {action:'hold',reason:'invalid_exit_observation'};
 const mark=side===1?bid-slippagePerSide:ask+slippagePerSide;
 const initial=entry-side*stopUsdPerOz,stop=Number.isFinite(armedStop)?(side===1?Math.max(initial,armedStop):Math.min(initial,armedStop)):initial;
 const move=(mark-entry)*side;
 const expired=at-openedAt>=holdMin*M;
 const activeTarget=position.dynamicTakeProfit===true&&Number.isFinite(position.activeTarget)&&position.activeTarget>0?position.activeTarget:targetUsdPerOz;
 const reason=context.deadlineFirst===true&&context.gap===true?'data_gap':context.deadlineFirst===true&&expired?'time_stop':side*(mark-stop)<=0?'stop':move>=activeTarget?'target':context.forceFlat===true?'risk_flat':context.gap===true?'data_gap':expired?'time_stop':null;
 if(reason)return {action:'close',reason:reason==='stop'&&position.protection&&side*(stop-initial)>1e-9?'protected_stop':reason,fill:mark};
 let nextStop=stop;
 // Advance the stop only after the current executable observation has passed exit checks.
 // No same-tick retroactive fill; the next observation may gap through the stop.
 const protection=position.protection,fee=2*context.commissionPerSide,R=stopUsdPerOz;
 if(protection&&[protection.breakEvenR,protection.lockR,protection.lockedProfitR,protection.trailDistanceR,protection.bufferR,fee].every(Number.isFinite)&&fee>=0&&protection.breakEvenR>0&&protection.lockR>=protection.breakEvenR&&protection.lockedProfitR>=0&&protection.trailDistanceR>0&&protection.bufferR>=0){
  const netMove=move-fee;let candidate=null;
  if(netMove>=R*protection.breakEvenR)candidate=entry+side*(fee+R*protection.bufferR);
  if(netMove>=R*protection.lockR){const profitLock=Math.max(fee+R*protection.lockedProfitR,move-R*protection.trailDistanceR);candidate=entry+side*profitLock;}
  if(candidate!==null&&side*(mark-candidate)>0)nextStop=side===1?Math.max(nextStop,candidate):Math.min(nextStop,candidate);
 }
 if(context.deadlineFirst===true&&Number.isFinite(context.commissionPerSide)&&context.commissionPerSide>=0&&move>=stopUsdPerOz){const be=entry+side*2*context.commissionPerSide;nextStop=side===1?Math.max(nextStop,be):Math.min(nextStop,be);}
 if(Number.isFinite(trailATR)&&trailATR>0&&Number.isFinite(context.closedATR)&&context.closedATR>0&&context.closedATRKnownAt<=at&&move>=stopUsdPerOz){
  const candidate=mark-side*trailATR*context.closedATR;
  nextStop=side===1?Math.max(nextStop,candidate):Math.min(nextStop,candidate);
 }
 let nextTarget=activeTarget;
 // Reprice target only on a genuinely closed, newly observed bar. Never lower past
 // the cost-aware floor or increase beyond 1.25x initial target; apply next tick.
 if(position.dynamicTakeProfit===true&&Number.isFinite(position.entryATR)&&position.entryATR>0&&Number.isFinite(position.entryCost)&&position.entryCost>=0&&Number.isFinite(context.closedATR)&&context.closedATR>0&&context.closedATRKnownAt<=at){
  const floor=Math.max(.8*targetUsdPerOz,3*position.entryCost),cap=1.25*targetUsdPerOz;
  if(floor<=cap){const candidate=Math.max(floor,Math.min(cap,targetUsdPerOz*context.closedATR/position.entryATR));nextTarget=move>=.5*R?Math.min(activeTarget,candidate):candidate;}
 }
 return {action:'hold',reason:'position_open',nextStop,...(position.dynamicTakeProfit===true?{nextTarget}: {})};
}
