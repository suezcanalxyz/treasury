import {createHash} from 'node:crypto';
import {GoldResearch,validateGoldConfig} from './research-momentum.mjs';
import {preset} from '../strategy-lifecycle.js';

export const GOLD_CANDIDATES=Object.freeze([
 {id:'GOLD-001',title:'Momentum',signalMode:'plain',atrMultiple:1.5,targetR:2,lookback:12},
 {id:'GOLD-002',title:'Confirmed breakout',signalMode:'confirmed',atrMultiple:1.5,targetR:2,lookback:12},
 {id:'GOLD-003',title:'Short target',signalMode:'confirmed',atrMultiple:1.5,targetR:1.25,lookback:12},
 {id:'GOLD-004',title:'Pullback',signalMode:'pullback',atrMultiple:1.5,targetR:1.5,lookback:12},
 {id:'GOLD-005',title:'Wide stop',signalMode:'confirmed',atrMultiple:2,targetR:1.25,lookback:12}
].map(Object.freeze));
export const isExperimental=s=>s?.engine==='gold-research-v1';
const fields=['realized','equity','peak','maxDD','decisions','last','position','day','dayStart','dailyCount','halted','dayHalted'];
const bars=['b15','b1','b4'];
export function candidateConfig(id,overrides={}){
 const c=GOLD_CANDIDATES.find(x=>x.id===id);if(!c)throw new RangeError('Unknown experimental candidate');
 const {id:_,title,...options}=c;
 // Tested price-only variants: never claim an available macro calendar.
 return validateGoldConfig({...options,macroFilter:false,calendarVerified:false,commissionUsdPerOz:.05,slippageUsd:.1,...overrides});
}
function stableId(subject,id){
 const x=createHash('sha256').update(JSON.stringify(['treasury-gold-paper-v1',subject,id])).digest('hex').slice(0,32).split('');
 x[12]='5';x[16]='8';const h=x.join('');return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');
}
export async function installGoldCandidates(db,subject){
 const selected=[];
 for(const c of GOLD_CANDIDATES){
  const id=stableId(subject,c.id),settings={...preset(),engine:'gold-research-v1',candidateId:c.id,riskPct:.25,maxDrawdownPct:3,maxSlippageUsd:.1,macroPauseMinutes:0,rules:{...preset().rules,entryCondition:'observe_only'}};
  await db.query("INSERT INTO treasury.treasury_strategy_revision(strategy_id,revision,title,thesis,entry_rules,exit_rules,tuning_notes,source_script,settings,author_subject,author_nickname) VALUES($1,1,$2,$3,$4,$5,$6,'',$7::jsonb,$8,'Treasury') ON CONFLICT DO NOTHING",[id,c.id+' · '+c.title,'Experimental paper only; historical tests negative.','Fixed research engine, closed H4/H1/M15 signals: '+c.signalMode,'ATR stop / target / time / daily loss / drawdown.','Virtual fractional USD; price-only candidate; modeled costs, no macro calendar; never auto-approved.',JSON.stringify(settings),subject]);
  const {rows:[row]}=await db.query('SELECT strategy_id,revision,title,settings FROM treasury.treasury_strategy_revision WHERE strategy_id=$1 AND revision=1 AND author_subject=$2',[id,subject]);
  if(!row||!isExperimental(row.settings)||row.settings.candidateId!==c.id)throw new Error('Experimental preset identity mismatch');
  selected.push(row);
 }
 return selected;
}
// Closed broker bid OHLC warms indicators only; fills are always fresh bid/ask ticks.
function aggregateComplete(rows,minutes,sourceMinutes,now){
 const width=minutes*60000,step=sourceMinutes*60000,groups=new Map();
 for(const row of rows){
  const t=Date.parse(row.bar_at),o=Number(row.open_price),h=Number(row.high_price),l=Number(row.low_price),c=Number(row.close_price);
  if(![t,o,h,l,c].every(Number.isFinite)||t%step||t+step>now||l<=0||h<Math.max(o,c,l)||l>Math.min(o,c))continue;
  const b=Math.floor(t/width)*width;if(b+width>now)continue;
  const entries=groups.get(b)||[];entries.push({t,open:o,high:h,low:l,close:c});groups.set(b,entries);
 }
 return [...groups].sort((a,b)=>a[0]-b[0]).flatMap(([t,values])=>{
  values.sort((a,b)=>a.t-b.t);
  if(values.length!==width/step||values.some((v,i)=>v.t!==t+i*step))return [];
  return [{t,open:values[0].open,high:Math.max(...values.map(v=>v.high)),low:Math.min(...values.map(v=>v.low)),close:values.at(-1).close,first:t,last:t+width-step}];
 });
}
export async function loadBrokerWarmup(db,connection,subject,now=Date.now()){
 const {rows}=await db.query(`SELECT a.resolution,a.bar_at,a.open_price,a.high_price,a.low_price,a.close_price FROM treasury.account_candle_archive a
 JOIN treasury.treasury_mt5_connection c ON c.id=a.connection_id
 WHERE a.connection_id=$1 AND c.author_subject=$2 AND c.environment='demo' AND c.status='verified_readonly'
 AND ((a.resolution='H1' AND a.bar_at>=to_timestamp($3/1000.0)-interval '35 days') OR (a.resolution='M1' AND a.bar_at>=to_timestamp($3/1000.0)-interval '1 day') OR (a.resolution='M15' AND a.bar_at>=to_timestamp($3/1000.0)-interval '7 days'))
 AND a.bar_at<to_timestamp($3/1000.0) ORDER BY a.bar_at LIMIT 3500`,[connection,subject,now]);
 const hourly=rows.filter(r=>r.resolution==='H1'),minute=rows.filter(r=>r.resolution==='M1');
 const native=aggregateComplete(rows.filter(r=>r.resolution==='M15'),15,15,now),derived=aggregateComplete(minute,15,1,now);
 const merged=new Map(derived.map(b=>[b.t,b]));for(const b of native)merged.set(b.t,b);
 const result={b15:[...merged.values()].sort((a,b)=>a.t-b.t),b1:aggregateComplete(hourly,60,60,now),b4:aggregateComplete(hourly,240,60,now)};
 const fresh=(list,step,grace)=>list.length&&now-(list.at(-1).t+step)<=grace;
 // Refuse stale or partial archives. No cross-provider price mixing.
 const tail=result.b15.slice(-13);if(tail.some((b,i)=>i>0&&b.t-tail[i-1].t!==900000))return null;
 if(result.b4.length<50||result.b1.length<50||result.b15.length<28||!fresh(result.b15,900000,1800000)||!fresh(result.b1,3600000,7200000)||!fresh(result.b4,14400000,18000000))return null;
 return result;
}
export function seedResearchPaper(settings,capital,seed){
 if(!seed)return null;
 const engine=new GoldResearch({capital,config:candidateConfig(settings.candidateId,settings.libraryRisk||{})});
 for(const key of bars){
  const b=engine[key];
  for(const v of seed[key]){
   const prev=b.closed.at(-1),tr=prev?Math.max(v.high-v.low,Math.abs(v.high-prev.close),Math.abs(v.low-prev.close)):v.high-v.low;
   b.previous20=b.e20;b.e20=b.e20==null?v.close:b.e20+(v.close-b.e20)*2/21;
   b.e50=b.e50==null?v.close:b.e50+(v.close-b.e50)*2/51;
   b.atr=b.atr==null?tr:(13*b.atr+tr)/14;b.n++;b.closed.push(v);if(b.closed.length>100)b.closed.shift();
  }
 }
 const research={version:1,candidateId:settings.candidateId,warmupSource:'broker_bid_ohlc'};
 for(const k of fields)research[k]=engine[k];
 for(const k of bars)research[k]=engine[k];
 return {research,symbol:'XAUUSD',lastTick:0,position:null,realized:0,equity:capital,peak:capital,halted:false,tradeCount:0,trades:[],warmup:{h4:engine.b4.n,h1:engine.b1.n,m15:engine.b15.n,ready:true,source:'broker_bid_ohlc'},decisions:{}};
}
export function advanceResearchPaper(previous,settings,capital,tick,now=Date.now()){
 const old=previous||{realized:0,equity:capital,peak:capital,tradeCount:0,trades:[],lastTick:0};
 if(!isExperimental(settings)||!Number.isFinite(capital)||capital<=0)throw new RangeError('Invalid research session');
 const {at,bid,ask,symbol}=tick;
 if(!Number.isFinite(at)||!Number.isFinite(bid)||!Number.isFinite(ask)||bid<=0||ask<bid||at<=Number(old.lastTick||0)||now-at>60000||at>now+5000||symbol!=='XAUUSD')return old;
 const engine=new GoldResearch({capital,config:candidateConfig(settings.candidateId,settings.libraryRisk||{})});
 if(old.research){
  if(old.research.version!==1||old.research.candidateId!==settings.candidateId)throw new Error('Research snapshot mismatch');
  for(const k of fields)if(Object.hasOwn(old.research,k))engine[k]=structuredClone(old.research[k]);
  for(const k of bars)Object.assign(engine[k],structuredClone(old.research[k]));
 }else if(old.lastTick||old.position||old.tradeCount)throw new Error('Missing research snapshot');
 engine.tick({at,bid,ask});
 const research={version:1,candidateId:settings.candidateId,warmupSource:old.research?.warmupSource||"live_quotes"};
 for(const k of fields)research[k]=engine[k];
 for(const k of bars)research[k]=engine[k];
 const toPosition=p=>p?{side:p.direction===1?'long':'short',entry:p.entry,openedAt:p.entryAt,ounces:p.ounces,stop:p.stop,signalBar:p.signalBar,virtualFractional:true}:null;
 const closed=engine.trades.map(t=>({...toPosition(t),exit:t.exit,closedAt:t.exitAt,pnl:t.pnl,reason:t.reason})).reverse();
 const position=toPosition(engine.position);
 if(position){position.mark=position.side==='long'?bid-engine.c.slippageUsd:ask+engine.c.slippageUsd;position.pnl=engine.equity-capital-engine.realized;position.markedAt=at;}
 return {research,symbol,lastTick:at,position,realized:engine.realized,equity:engine.equity,peak:engine.peak,halted:engine.halted,tradeCount:Number(old.tradeCount||0)+closed.length,trades:[...closed,...(old.trades||[])].slice(0,100),warmup:{h4:engine.b4.n,h1:engine.b1.n,m15:engine.b15.n,ready:engine.b4.n>=50&&engine.b1.n>=50&&engine.b15.n>=28,source:research.warmupSource},decisions:engine.decisions};
}

export function canWarmRunningLeg(leg){
 const st=leg.paper_state||{},cap=Number(leg.allocated_usd);
 return leg.active&&isExperimental(leg.settings)&&!st.warmup?.ready&&!st.halted&&!st.position&&!st.tradeCount&&
   Number(st.realized||0)===0&&Number(st.equity??cap)===cap&&!(st.trades||[]).length;
}
// Called only after authentic broker history is stored. Never creates historical fills.
export async function warmRunningDemo(db,connection,subject){
 const {rows:[demo]}=await db.query("SELECT id FROM treasury.treasury_demo WHERE connection_id=$1 AND author_subject=$2 AND stopped_at IS NULL AND stop_requested_at IS NULL AND mode='manual' AND market_source='live_quote' FOR UPDATE",[connection,subject]);
 if(!demo)return 0;
 const {rows:legs}=await db.query('SELECT l.*,s.settings FROM treasury.treasury_demo_leg l JOIN treasury.treasury_strategy_revision s USING(strategy_id,revision) WHERE l.demo_id=$1 FOR UPDATE OF l',[demo.id]);
 const eligible=legs.filter(canWarmRunningLeg);if(!eligible.length)return 0;
 const cutoff=Math.min(...eligible.map(l=>Number(l.paper_state?.lastTick||Date.now())));
 const seed=await loadBrokerWarmup(db,connection,subject,cutoff);if(!seed)return 0;
 for(const leg of eligible){
  const old=leg.paper_state||{},next=seedResearchPaper(leg.settings,Number(leg.allocated_usd),seed);
  next.lastTick=Number(old.lastTick||0);next.decisions=old.decisions||{};next.research.decisions=next.decisions;
  next.research.last=old.research?.last||null;
  // Preserve observed partial bar only if it is strictly after the seeded closed bars.
  for(const k of bars){const current=old.research?.[k]?.current;if(current&&current.t>next.research[k].closed.at(-1).t)next.research[k].current=current;}
  await db.query('UPDATE treasury.treasury_demo_leg SET paper_state=$2 WHERE id=$1',[leg.id,JSON.stringify(next)]);
 }
 return eligible.length;
}
