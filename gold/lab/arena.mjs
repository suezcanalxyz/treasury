import {transformHorizonSignal} from './direction-horizon.mjs';
import {ingestIntrabar,intrabarEntry} from './intrabar.mjs';
import {adaptiveLearning,recordAdaptive,adaptivePortfolio,adaptiveCapacity} from './adaptive-engine.mjs';
import {silverEvidence} from './external-evidence.mjs';
import {marketRegime,regimeCompatibility,macroContextFeatures} from './market-intelligence.mjs';
import {learningFeatures,observeOutcome,forecastOutcome,rankCandidates,qualityEvidence} from './market-learning.mjs';
import {closedBucket,knownClosureBetween} from './history-continuity.mjs';
import {STRATEGIES,evaluatePriceOnly,evaluateExit,features,validBars} from './strategy-library.mjs';
import {LIBRARY} from './library-review.mjs';
import {advanceResearchPaper,seedResearchPaper} from './paper-basket.js';
const MIN=60000,FRAMES=[1,5,15,60,240],BY_ID=new Map(LIBRARY.map(s=>[s.id,s]));
export const ARENA_VERSION=1;
export const COSTS=Object.freeze({slippagePerSide:.10,commissionPerSide:.05});
export const needsExternal=s=>['event','intermarket','vwap'].includes(s.signal);
const utcDay=t=>Math.floor(t/86400000);
const valid=q=>[q.at,q.bid,q.ask].every(Number.isFinite)&&q.bid>0&&q.ask>=q.bid;
const mark=(p,q,costs)=>p.side===1?q.bid-costs.slippagePerSide:q.ask+costs.slippagePerSide;
const pnl=(p,price,costs)=>(price-p.entry)*p.side*p.ounces-2*costs.commissionPerSide*p.ounces;
export function arenaSelection(family='ALL',desk='ALL',strategy='ALL'){
 const result=STRATEGIES.filter(s=>(family==='ALL'||s.family===family)&&(desk==='ALL'||s.desk===desk)&&(strategy==='ALL'||s.id===strategy));
 if(!result.length)throw new RangeError('No matching strategies');return result;
}
export function createArena({ids,capital,at,seed={},definitions=null}){
 if(!Array.isArray(ids)||!ids.length||ids.length>LIBRARY.length||new Set(ids).size!==ids.length||ids.some(id=>!BY_ID.has(id))||!Number.isFinite(capital)||capital<100||capital>10000||!Number.isSafeInteger(at))throw new RangeError('Invalid arena parameters');
 return {version:ARENA_VERSION,capital,startedAt:at,lastTick:at,quotes:0,barBasis:'broker_bid',mode:'price_only_exploratory',bars:Object.fromEntries(FRAMES.map(tf=>[tf,{closed:(seed[tf]||[]).filter(b=>b.t+tf*MIN<=at).slice(-120),current:null}])),
 legs:ids.map(id=>({id,definition:definitions?.find(s=>s.id===id)||BY_ID.get(id),equity:capital,realized:0,peak:capital,maxDD:0,day:utcDay(at),dayStart:capital,dailyCount:0,dayHalted:false,trades:0,wins:0,grossWin:0,grossLoss:0,position:null,halted:false,reason:needsExternal(BY_ID.get(id))?'external_evidence_unavailable':'awaiting_closed_bar',decisions:{},recent:[]}))};
}
function updateBars(state,q){
 const boundaries=new Set();
 for(const tf of FRAMES){
  const b=state.bars[tf],width=tf*MIN,t=Math.floor(q.at/width)*width,old=b.current;
  if(old&&old.t!==t){
   // A sampled bar is usable only if its first/last observations cover the bucket
   // and no gap exceeded 30s. An incomplete bar is omitted, never fabricated.
   if(old.first-old.t<=15000&&old.t+width-old.last<=15000&&old.maxGap<=30000){
    const {t,o,h,l,c}=old;if(!b.closed.some(x=>x.t===t)){b.closed.push({t,o,h,l,c});if(b.closed.length>120)b.closed.shift();}boundaries.add(tf);
   }
   b.current=null;
  }
  if(!b.current)b.current={t,o:q.bid,h:q.bid,l:q.bid,c:q.bid,first:q.at,last:q.at,maxGap:0};
  else{const c=b.current;c.h=Math.max(c.h,q.bid);c.l=Math.min(c.l,q.bid);c.c=q.bid;c.maxGap=Math.max(c.maxGap,q.at-c.last);c.last=q.at;}
 }
 return boundaries;
}
const reject=(l,r)=>{l.reason=r;l.decisions[r]=(l.decisions[r]||0)+1;};
function close(l,q,result,costs,state){
 const p=l.position,v=pnl(p,result.fill,costs);recordAdaptive(l,p,v);
 if(p.learningFeatures&&p.initialRiskUsd>0)observeOutcome(l.marketLearning??={},p.learningFeatures,v/p.initialRiskUsd);
 l.realized+=v;l.equity=l.capital+l.realized;l.trades++;if(v>0){l.wins++;l.grossWin+=v;}else l.grossLoss-=v;
 const stats=l.exitStats??={closed:0,losers:0,losersPreviouslyNetFavorable:0,byReason:{}};stats.closed++;if(v<0){stats.losers++;if((p.mfe??0)>2*costs.commissionPerSide)stats.losersPreviouslyNetFavorable++;}const bucket=stats.byReason[result.reason]??={count:0,pnl:0};bucket.count++;bucket.pnl+=v;
 l.recent.unshift({openedAt:p.openedAt,closedAt:q.at,side:p.side,entry:p.entry,exit:result.fill,ounces:p.ounces,pnl:v,reason:result.reason,entryRegime:p.entryRegime??null,entryRiskPct:p.entryRiskPct??null,learningFeatures:p.learningFeatures??null,entryForecast:p.entryForecast??null,initialRiskUsd:p.initialRiskUsd??null,mfe:p.mfe??null,mae:p.mae??null});l.recent=l.recent.slice(0,100);
 if(state?.mode==='historical_price_only'&&state.researchTradeTrace===true){
  const trace=state.tradeTrace??=[];
  if(trace.length>=200000)throw Error('Trade trace limit exceeded');
  trace.push({...l.recent[0],id:l.id,family:l.definition?.family??null,stopUsdPerOz:p.stopUsdPerOz,targetUsdPerOz:p.targetUsdPerOz,entryBid:p.entryBid,entryAsk:p.entryAsk,exitBid:q.bid,exitAsk:q.ask,signalDiagnostics:p.traceDiagnostics??null,marketContext:p.traceMarketContext??null,feePerSide:costs.commissionPerSide,slippagePerSide:costs.slippagePerSide});
 }
 l.position=null;l.reason=result.reason;
}
// Independent research accounts, NOT a jointly managed portfolio. No broker order path.
// All calculations are on observed samples and modeled costs; no leverage.
export function advanceArena(state,q){
 if(state.version!==ARENA_VERSION||!valid(q)||q.at<=state.lastTick)return state;
 const costs=state.mode==='historical_price_only'&&state.researchCostStress===true?{slippagePerSide:.25,commissionPerSide:.10}:COSTS;
 const gap=q.at-state.lastTick,boundaries=updateBars(state,q),day=utcDay(q.at);
 for(const tf of state.pendingHistoryFrames||[])boundaries.add(tf);
 // A new demo may evaluate the latest genuinely closed, fresh bar on its first live quote.
 // Never replay a signal at a historical fill, or use an incomplete/future candle.
 const startup=state.startupPolicy==='latest_closed_v1'&&state.quotes===0;
 if(startup)for(const tf of FRAMES){const last=state.bars[tf].closed.at(-1);if(last&&last.t+tf*MIN<=q.at&&q.at-last.t-tf*MIN<=tf*MIN)boundaries.add(tf);}
 state.pendingHistoryFrames=[];
 const adaptiveMode=state.adaptivePolicy==='adaptive_v1',portfolio=adaptiveMode?adaptivePortfolio(state,q,costs):null;
 if(adaptiveMode&&state.legs.some(l=>l.definition?.signal==='intrabar'))ingestIntrabar(state,q);
 const independent=state.mode==='historical_price_only'&&state.researchShadowIndependent===true;
 const ranked=state.mode==='historical_price_only'&&state.researchLearningRank===true&&!independent;
 const learnEnabled=ranked||independent;
 const proposals=[];
 const openCandidate=({l,s,signal,learning,forecast})=>{
  const entry=signal.side===1?q.ask+costs.slippagePerSide:q.bid-costs.slippagePerSide;
  let budget=l.equity*(signal.risk?.riskPct??s.risk.riskPct)/100;
  if(independent){budget*=.65;}else if(adaptiveMode){const learn=adaptiveLearning(l,signal.regime);l.adaptiveLearning=learn;budget*=learn.scale;if(budget<=0){reject(l,'adaptive_negative_expectancy');return;}const room=adaptiveCapacity(state,signal.side,entry,signal.stopUsdPerOz,signal.estimatedCostUsdPerOz,budget);budget=room.budget;if(budget<=0){reject(l,room.reason);return;}}
  const oz=Math.floor(Math.min(budget/(signal.stopUsdPerOz+signal.estimatedCostUsdPerOz),l.equity/entry,1)*1000)/1000;
  if(oz<.001){reject(l,'virtual_minimum_size');return;}
  l.position={side:signal.side,entry,openedAt:q.at,ounces:oz,stopUsdPerOz:signal.stopUsdPerOz,targetUsdPerOz:signal.targetUsdPerOz,holdMin:signal.risk?.holdMin??s.risk.holdMin,trailATR:s.risk.trailATR??null,protection:s.protection??null,...(state.mode==='historical_price_only'&&state.researchFamilyExits===true?{exitFamily:s.family}:{}),...(adaptiveMode?{adaptive:{tf:s.tf,setup:signal.setup??s.signal},entryCost:signal.estimatedCostUsdPerOz,initialRiskUsd:oz*(signal.stopUsdPerOz+signal.estimatedCostUsdPerOz)}:{}),...(learnEnabled?{learningFeatures:learning,entryForecast:forecast}:{}),entryRegime:signal.regime,entryRiskPct:signal.risk?.riskPct??s.risk.riskPct,mfe:0,mae:0};
  if(state.mode==='historical_price_only'&&state.researchHorizonConfig){l.position.researchHardExit=true;l.position.protection=null;l.position.trailATR=null;}
  if(state.mode==='historical_price_only'&&state.researchTradeTrace===true){Object.assign(l.position,{entryBid:q.bid,entryAsk:q.ask,traceDiagnostics:signal.diagnostics??null,traceMarketContext:l.lastMarketContext??null});}
  l.dailyCount++;l.reason='position_open';l.equity=state.capital+l.realized+pnl(l.position,mark(l.position,q,costs),costs);
 };
 for(const l of state.legs){
  const s=l.definition||BY_ID.get(l.id);if(!s)throw new Error('Unknown persisted variant');
  l.capital=state.capital;
  if(s.signal==='legacy_gold'){
   const settings={engine:'gold-research-v1',candidateId:s.id,libraryRisk:{riskPct:s.risk.riskPct,atrMultiple:s.risk.stopATR,targetR:s.risk.targetR,maxHoldMinutes:s.risk.holdMin,maxSpreadFraction:s.risk.maxCostFraction}};
   if(!l.legacyState){
    const seed=Object.fromEntries([[15,'b15'],[60,'b1'],[240,'b4']].map(([tf,k])=>[k,state.bars[tf].closed.filter(b=>b.t+tf*MIN<=state.startedAt).map(b=>({t:b.t,open:b.o,high:b.h,low:b.l,close:b.c,first:b.t,last:b.t+tf*MIN-MIN}))]));
    const adequate=seed.b4.length>=50&&seed.b1.length>=50&&seed.b15.length>=28&&state.startedAt-seed.b4.at(-1).t<=9*3600000&&state.startedAt-seed.b1.at(-1).t<=3*3600000&&state.startedAt-seed.b15.at(-1).t<=45*60000&&seed.b15.slice(-13).every((b,i,a)=>!i||b.t-a[i-1].t===15*MIN);
    l.legacyState=adequate?seedResearchPaper(settings,state.capital,seed):null;
   }
   const prev=l.legacyState, next=advanceResearchPaper(prev,settings,state.capital,{...q,symbol:'XAUUSD'},q.at);
   const n=next.tradeCount-(prev?.tradeCount||0);
   for(const t of next.trades.slice(0,n)){if(t.pnl>0){l.wins++;l.grossWin+=t.pnl;}else l.grossLoss-=t.pnl;l.recent.unshift({...t,side:t.side==='long'?1:-1});}
   l.recent=l.recent.slice(0,100);l.legacyState=next;l.equity=next.equity;l.realized=next.realized;l.trades=next.tradeCount;l.peak=next.peak;l.maxDD=next.research?.maxDD||0;l.halted=next.halted;l.position=next.position?{...next.position,side:next.position.side==='long'?1:-1}:null;l.decisions=next.decisions||{};l.reason=next.position?'position_open':next.halted?'risk_limit':next.warmup?.ready?'waiting_for_setup':'warmup_or_bar_gap';continue;
  }
  if(l.position){const p=l.position,move=(mark(p,q,costs)-p.entry)*p.side;p.mfe=Math.max(p.mfe??0,move);p.mae=Math.min(p.mae??0,move);l.equity=state.capital+l.realized+pnl(p,mark(p,q,costs),costs);}
  if(day!==l.day){l.day=day;l.dayStart=l.equity;l.dailyCount=0;l.dayHalted=false;}
  l.peak=Math.max(l.peak,l.equity);l.maxDD=Math.max(l.maxDD,100*(l.peak-l.equity)/l.peak);
  const experimental=['historical_price_only','paper_v2_exploratory'].includes(state.mode)&&state.researchUnlimitedTrades===true&&s.profile==='paper_v2';
  if(l.maxDD>=(experimental?10:3))l.halted=true;
  if(l.equity<=l.dayStart*(experimental?.97:.99))l.dayHalted=true;
  const dailyBlocked=l.dayHalted===true;
  if(l.position){
   const closed=state.bars[s.tf].closed,atr=l.position.trailATR&&boundaries.has(s.tf)&&closed.length>=60?features(closed).atr:null;
   const x=evaluateExit(l.position,{...q,slippagePerSide:costs.slippagePerSide},{forceFlat:l.halted||dailyBlocked||(!independent&&(portfolio?.halted||portfolio?.dayHalted))||!analyticalOpen(q.at),gap:gap>120000,deadlineFirst:experimental||(['historical_price_only','paper_v2_matched','paper_v3_research','paper_optimized'].includes(state.mode)&&state.researchMatchedRisk===true&&s.profile==='paper_v2'),commissionPerSide:costs.commissionPerSide,closedATR:atr,closedATRKnownAt:closed.at(-1)?.t+s.tf*MIN,closedBar:boundaries.has(s.tf)?closed.at(-1):null});
   if(x.action==='close')close(l,q,x,costs,state);else if(Number.isFinite(x.nextStop))l.position.armedStop=x.nextStop;
   continue;
  }
  if(needsExternal(s)&&s.externalSilver!==true){l.reason='external_evidence_unavailable';continue;}
  if(l.halted||dailyBlocked||(l.dailyCount>=5&&!experimental)){l.reason='risk_limit';continue;}
  const externalSignal=s.externalSilver===true?silverEvidence(state.bars[15].closed,state.externalSilverBars,q.at):null;
  if(s.externalSilver===true&&!externalSignal){l.reason='external_evidence_unavailable';continue;}
  const intra=s.signal==='intrabar';
  if(intra){if(!adaptiveMode){reject(l,'intrabar_requires_adaptive_risk');continue;}if(!analyticalOpen(q.at)||!analyticalOpen(q.at+s.risk.holdMin*MIN)){reject(l,'analytical_hours');continue;}if(l.lastIntrabarAt&&q.at-l.lastIntrabarAt<s.params.decisionMs)continue;l.lastIntrabarAt=q.at;if(l.recent[0]&&q.at-l.recent[0].closedAt<s.params.cooldownMs){reject(l,'intrabar_cooldown');continue;}}
  else{if(!boundaries.has(s.tf)&&!externalSignal)continue;const closedAt=state.bars[s.tf].closed.at(-1)?.t;if(!Number.isFinite(closedAt)||closedAt===l.lastEvaluatedBar)continue;l.lastEvaluatedBar=closedAt;}
  if(gap>30000){reject(l,"quote_gap");continue;}
  const higher=s.tf===60?240:60;
  let signal=intra?intrabarEntry(s,state.intrabarQuotes??[],q,costs):evaluatePriceOnly(l.id,{...q,quoteAt:q.at,bars:state.bars[s.tf].closed,context:{costs,higherBars:state.bars[higher].closed,microHigherBars:state.bars[5].closed,adaptiveHigherBars:state.bars[s.tf===1?5:s.tf===5?15:s.tf===15?60:240].closed,historyCalendar:state.historyPolicy?.calendar===true,intermarket:externalSignal},riskState:{allowed:true}},s);
  if(adaptiveMode)l.lastSignalDiagnostics={at:q.at,reason:signal.reason,regime:signal.regime??null,...(signal.diagnostics||{})};
  if(!signal.side){reject(l,signal.reason);continue;}
  // Opt-in historical challenger only; existing paper sessions retain their frozen path.
  let entryContext=null;
  if(state.mode==='historical_price_only'&&(state.researchRegimeGate===true||learnEnabled)){
   const tf=s.tf,higherTf=tf===1?5:tf===5?15:tf===15?60:240;
   const fastBars=state.bars[tf].closed,higherBars=state.bars[higherTf].closed;
   const calendar=state.historyPolicy?.calendar===true;
   const fast=validBars(fastBars,tf,q.at,60,calendar)?features(fastBars):null;
   const contextHigher=validBars(higherBars,higherTf,q.at,60,calendar)?features(higherBars):null;
   const regime=marketRegime({fast,higher:contextHigher,at:q.at,external:state.researchExternal??{},macro:state.researchMacro??[]});
   entryContext=regime;
   const compatibility=regimeCompatibility(s.family,regime.regime);
   l.lastMarketContext={at:q.at,...regime,compatibility};
   if(state.researchRegimeGate===true&&compatibility==='observe'){reject(l,'market_regime_incompatible');continue;}
   if(state.researchIntermarketGate===true){const counts=state.intermarketCoverage??={evaluated:0,withTwoSources:0,conflicts:0};counts.evaluated++;if(regime.externalCoverage>=2)counts.withTwoSources++;if(regime.externalDirection&&regime.externalDirection!==signal.side&&['TR','SW','BO'].includes(s.family))counts.conflicts++;}
   if(state.researchIntermarketGate===true&&regime.externalDirection!==null&&regime.externalDirection!==0&&['TR','SW','BO'].includes(s.family)&&regime.externalDirection!==signal.side){reject(l,'market_intermarket_conflict');continue;}
  }
  if(state.mode==='historical_price_only'&&state.researchHorizonConfig){
   if(!analyticalOpen(q.at+state.researchHorizonConfig.minutes*MIN)){reject(l,'horizon_outside_hours');continue;}
   signal=transformHorizonSignal(signal,state.researchHorizonConfig);
  }
  const learning=learningFeatures(signal,entryContext);
  if(learning&&state.mode==='historical_price_only'&&state.researchMacroConditioning===true){
   learning.macroContext=macroContextFeatures(state.researchDailyContext,state.researchExternal,q.at);
   const counts=state.macroCoverage??={signals:0,rates:0,risk:0,both:0};counts.signals++;
   if(learning.macroContext.rateSource)counts.rates++;
   if(learning.macroContext.risk!=='unknown')counts.risk++;
   if(learning.macroContext.coverage===2)counts.both++;
  }
  const forecast=forecastOutcome(state.researchShadowModels?.[l.id]??l.marketLearning,learning);
  if(ranked&&state.researchQualityGate===true){
   const quality=qualityEvidence(state.researchFrozenModels?.[l.id],learning);
   l.lastQualityEvidence={at:q.at,...quality};
   if(!quality.allowed){reject(l,quality.reason);continue;}
  }
  const proposal={id:s.id,l,s,signal,learning,forecast,costFraction:signal.estimatedCostUsdPerOz/signal.targetUsdPerOz};
  if(ranked)proposals.push(proposal);else openCandidate(proposal);
 }
 if(ranked)for(const proposal of rankCandidates(proposals)){
  adaptivePortfolio(state,q,costs);
  openCandidate(proposal);
 }
 state.lastTick=q.at;state.quotes++;return state;
}
export const ANALYTICAL_PAUSE_UTC=Object.freeze({start:21,end:23});
export function analyticalOpen(at){
 const d=new Date(at),h=d.getUTCHours();
 return d.getUTCDay()>0&&d.getUTCDay()<6&&!(h>=ANALYTICAL_PAUSE_UTC.start&&h<ANALYTICAL_PAUSE_UTC.end);
}
export function arenaSummary(state){
 const rows=state.legs.map(l=>{const s=l.definition||BY_ID.get(l.id);return {...l,title:s.title,family:s.family,desk:s.desk,tf:s.tf,version:s.version,external:needsExternal(s),returnPct:100*(l.equity-state.capital)/state.capital,profitFactor:l.grossLoss>0?l.grossWin/l.grossLoss:null,winRate:l.trades?l.wins/l.trades:null,expectancy:l.trades?l.realized/l.trades:null,autoEligible:false};});
 return {version:state.version,capitalPerStrategy:state.capital,allocated:state.capital*rows.length,equity:rows.reduce((s,l)=>s+l.equity,0),realized:rows.reduce((s,l)=>s+l.realized,0),open:rows.filter(l=>l.position).length,trades:rows.reduce((s,l)=>s+l.trades,0),quotes:state.quotes,lastTick:state.lastTick,startedAt:state.startedAt,mode:state.mode,intermarketCoverage:state.intermarketCoverage??null,macroCoverage:state.macroCoverage??null,adaptivePolicy:state.adaptivePolicy??null,adaptivePortfolio:state.adaptivePortfolio??null,barBasis:state.barBasis,warmup:Object.fromEntries(FRAMES.map(tf=>[tf,state.bars[tf].closed.length])),costs:state.mode==='historical_price_only'&&state.researchCostStress===true?{slippagePerSide:.25,commissionPerSide:.10}:COSTS,historyPolicy:state.historyPolicy??null,historyCoverage:Object.fromEntries(FRAMES.map(tf=>{const bars=state.bars[tf].closed;let count=bars.length?1:0;for(let i=bars.length-1;i>0;i--){if(bars[i].t-bars[i-1].t===tf*MIN||state.historyPolicy?.calendar===true&&knownClosureBetween(bars[i-1].t+tf*MIN,bars[i].t,tf*MIN))count++;else break;}return [tf,{count:bars.length,contiguous:count,lastClosed:bars.at(-1)?.t??null}];})),rows};
}
// Seed only complete closed broker bid bars. M5 from M1; H4 from H1.
export function brokerSeed(rows,at,calendar=false){
 const result={};const source=[...rows],nativeH1=new Set(source.filter(r=>r.resolution==='H1').map(r=>Date.parse(r.bar_at))),groupsH1=new Map();
 for(const r of source.filter(r=>r.resolution==='M1')){const t=Date.parse(r.bar_at),bucket=Math.floor(t/3600000)*3600000;if(nativeH1.has(bucket)||bucket+3600000>at)continue;const g=groupsH1.get(bucket)||[];g.push(r);groupsH1.set(bucket,g);}
 for(const [t,g] of groupsH1){g.sort((a,b)=>Date.parse(a.bar_at)-Date.parse(b.bar_at));if(g.length===60&&g.every((r,i)=>Date.parse(r.bar_at)===t+i*MIN)){const h=g.map(r=>Number(r.high_price)),l=g.map(r=>Number(r.low_price));source.push({resolution:'H1',bar_at:new Date(t),open_price:g[0].open_price,high_price:Math.max(...h),low_price:Math.min(...l),close_price:g.at(-1).close_price});}}
 for(const tf of FRAMES){
  const res=tf===240||tf===60?'H1':tf===15?'M15':'M1',step=res==='H1'?60:res==='M15'?15:1,groups=new Map();
  for(const r of source.filter(r=>r.resolution===res)){
   const t=Date.parse(r.bar_at),o=Number(r.open_price),h=Number(r.high_price),l=Number(r.low_price),c=Number(r.close_price);
   if(![t,o,h,l,c].every(Number.isFinite)||t%(step*MIN)||t+step*MIN>at||l<=0||h<Math.max(o,l,c)||l>Math.min(o,c))continue;
   const bucket=Math.floor(t/(tf*MIN))*tf*MIN;if(bucket+tf*MIN>at)continue;
   const g=groups.get(bucket)||[];g.push({t,o,h,l,c});groups.set(bucket,g);
  }
  result[tf]=[...groups.entries()].sort((a,b)=>a[0]-b[0]).flatMap(([t,g])=>{
   g.sort((a,b)=>a.t-b.t);const expected=Array.from({length:tf/step},(_,i)=>t+i*step*MIN);const actual=new Set(g.map(b=>b.t));if(actual.size!==g.length||expected.some(x=>!actual.has(x)&&!(calendar&&tf===240&&closedBucket(x,step*MIN))))return [];
   return [{t,o:g[0].o,h:Math.max(...g.map(b=>b.h)),l:Math.min(...g.map(b=>b.l)),c:g.at(-1).c}];
  }).slice(-120);
  if(tf===15){
   const g=new Map();
   for(const r of rows.filter(r=>r.resolution==='M1')){
    const t=Date.parse(r.bar_at),o=Number(r.open_price),h=Number(r.high_price),l=Number(r.low_price),c=Number(r.close_price);
    if(![t,o,h,l,c].every(Number.isFinite)||t%MIN||t+MIN>at||l<=0||h<Math.max(o,l,c)||l>Math.min(o,c))continue;
    const bucket=Math.floor(t/(tf*MIN))*tf*MIN;if(bucket+tf*MIN>at)continue;
    const a=g.get(bucket)||[];a.push({t,o,h,l,c});g.set(bucket,a);
   }
   const m=new Map();
   for(const [t,a] of g){a.sort((x,y)=>x.t-y.t);if(a.length===tf&&a.every((b,i)=>b.t===t+i*MIN))m.set(t,{t,o:a[0].o,h:Math.max(...a.map(b=>b.h)),l:Math.min(...a.map(b=>b.l)),c:a.at(-1).c});}
   for(const b of result[tf])m.set(b.t,b);
   result[tf]=[...m.values()].sort((a,b)=>a.t-b.t).slice(-120);
  }
 }return result;
}

export function refreshArenaHistory(state,history,at){
 state.externalSilverBars=history.clock?(history.silver??[]):[];
 if(!history.clock){
  if(!state.historyPolicy){for(const tf of FRAMES)state.bars[tf].closed=state.bars[tf].closed.filter(b=>b.t>=state.startedAt);state.historyPolicy={version:2,calendar:false,clock:null,refreshedAt:at};}
  else state.historyPolicy={...state.historyPolicy,calendar:false,refreshedAt:at};
  return;
 }
 const seed=brokerSeed(history.rows,at,history.calendar);
 const prior=state.historyPolicy?.clock;
 const pending=new Set(state.pendingHistoryFrames||[]);
 const same=prior&&prior.offsetSeconds===history.clock.offsetSeconds&&prior.regimeFrom===history.clock.regimeFrom;
 for(const tf of FRAMES){
  const previous=state.bars[tf].closed.at(-1)?.t??-Infinity;
  const affected=new Set((history.conflicts??[]).filter(r=>{const step=r.resolution==='M1'?1:r.resolution==='M15'?15:60;return tf===step||tf>step&&tf%step===0;}).map(r=>Math.floor(Date.parse(r.bar_at)/(tf*MIN))*tf*MIN));
  const m=new Map(state.bars[tf].closed.filter(b=>b.t+tf*MIN<=at&&(same||b.t>=state.startedAt)&&!affected.has(b.t)).map(b=>[b.t,b]));
  for(const b of seed[tf])m.set(b.t,b);
  state.bars[tf].closed=[...m.values()].sort((a,b)=>a.t-b.t).slice(-120);
  const last=state.bars[tf].closed.at(-1);if(last&&last.t>previous&&last.t+tf*MIN>state.startedAt&&at-last.t-tf*MIN<=tf*MIN)pending.add(tf);
 }
 state.pendingHistoryFrames=[...pending];state.historyPolicy={version:2,calendar:history.calendar,clock:history.clock,refreshedAt:at};
}
