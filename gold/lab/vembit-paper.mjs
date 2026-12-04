// Vembit marks are observations, not broker bid/ask. Explicit immutable paper
// profile converts them to simulated quotes and bars at the same price basis.
import {advanceArena,createArena,refreshArenaHistory,arenaSummary} from './arena.mjs';
import {preparationStatus} from './demo-preparation.mjs';
const FRAMES={'1m':60000,'15m':900000,'1h':3600000};
const RES={'1m':'M1','15m':'M15','1h':'H1'};
const finitePositive=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
export function vembitPaperProfile(spreadUsd){
 if(!finitePositive(spreadUsd)||spreadUsd>20)throw new RangeError('explicit_model_spread_required');
 return Object.freeze({id:'vembit_fixed_spread_v1',spreadUsd,source:'vembit',priceBasis:'modeled_bid_from_mark'});
}
function validProfile(p){return p?.id==='vembit_fixed_spread_v1'&&p.source==='vembit'&&p.priceBasis==='modeled_bid_from_mark'&&finitePositive(p.spreadUsd)&&p.spreadUsd<=20}
export function modeledQuote(mark,profile,at=Date.now()){
 if(!validProfile(profile)||mark?.source!=='vembit'||mark.symbol!=='XAUUSD'||mark.priceBasis!=='provider_mark'||mark.bidAskVerified!==false||!Number.isSafeInteger(mark.at)||!Number.isSafeInteger(at)||mark.at>at||at-mark.at>15000||!finitePositive(mark.mark)||mark.mark<=profile.spreadUsd/2)return null;
 return {at:mark.at,bid:mark.mark-profile.spreadUsd/2,ask:mark.mark+profile.spreadUsd/2,spreadModeled:true};
}
export function modeledHistory(rows,profile,at){
 if(!validProfile(profile)||!Array.isArray(rows)||!Number.isSafeInteger(at))throw new RangeError('invalid_vembit_history');
 const half=profile.spreadUsd/2,seen=new Set(),mapped=[];
 for(const b of rows){
  const step=FRAMES[b?.interval];
  if(b?.source!=='vembit'||b.symbol!=='XAUUSD'||b.priceBasis!=='provider_mark'||!step||!Number.isSafeInteger(b.t)||b.t%step||b.closedAt!==b.t+step||b.closedAt>at||![b.o,b.h,b.l,b.c].every(x=>finitePositive(x)&&x>half)||b.h<Math.max(b.o,b.l,b.c)||b.l>Math.min(b.o,b.c))continue;
  const key=b.interval+':'+b.t;if(seen.has(key))throw new RangeError('duplicate_mark_candle');seen.add(key);
  mapped.push({resolution:RES[b.interval],bar_at:new Date(b.t).toISOString(),open_price:b.o-half,high_price:b.h-half,low_price:b.l-half,close_price:b.c-half});
 }
 return {rows:mapped,clock:{offsetSeconds:0,regimeFrom:0,source:'vembit_utc'},calendar:false,silver:[]};
}
export function prepareVembitPaper({definitions,mark,rows,profile,at}){
 const q=modeledQuote(mark,profile,at);
 return {...preparationStatus(modeledHistory(rows,profile,at),at,definitions,q?.at??NaN),marketSource:'vembit',virtual:true,spreadModeled:true,costProfile:profile};
}
export function createVembitPaper({definitions,capital,at,mark,rows,profile,variant='baseline'}){
 if(!Array.isArray(definitions)||!definitions.length||definitions.some(s=>s.family==='GOLD')||!['baseline','paper_optimized'].includes(variant))throw new RangeError('invalid_paper_definition');
 if(!prepareVembitPaper({definitions,mark,rows,profile,at}).ready)throw new RangeError('vembit_feed_or_history_not_ready');
 const state=createArena({ids:definitions.map(s=>s.id),definitions,capital,at});
 state.walletType='native_virtual';state.marketSource='vembit';state.barBasis='modeled_bid_from_mark';state.costProfile={...profile};
 if(variant==='paper_optimized'){state.mode='paper_optimized';state.researchMatchedRisk=true;state.startupPolicy='latest_closed_v1';state.adaptivePolicy='adaptive_v1';}
 refreshArenaHistory(state,modeledHistory(rows,state.costProfile,at),at);
 return state;
}
export function advanceVembitPaper(state,mark,at,rows){
 if(state?.marketSource!=='vembit'||state.walletType!=='native_virtual'||!validProfile(state.costProfile))throw new RangeError('invalid_vembit_session');
 const q=modeledQuote(mark,state.costProfile,at);
 if(!q||q.at<=state.lastTick)return state;
 if(rows!==undefined)refreshArenaHistory(state,modeledHistory(rows,state.costProfile,q.at),q.at);
 return advanceArena(state,q);
}
export function vembitPaperSummary(state){
 return {...arenaSummary(state),marketSource:'vembit',walletType:'native_virtual',brokerConnected:false,spreadModeled:true,costProfile:{...state.costProfile},executionEnabled:false};
}
