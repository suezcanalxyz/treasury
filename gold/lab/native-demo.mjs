import {advanceArena,createArena,refreshArenaHistory,arenaSummary} from './arena.mjs';
import {preparationStatus} from './demo-preparation.mjs';

// Native virtual account: no MT5 wallet or broker identity is an input.
export const NATIVE_DEMO_SOURCE='oanda_practice';
export const NATIVE_DEMO_MAX_AGE=45000;
const positive=n=>typeof n==='number'&&Number.isFinite(n)&&n>0;
const FRAME_MS={M1:60000,M15:900000,H1:3600000};
export function nativeQuoteReady(q,at){
 return q?.source===NATIVE_DEMO_SOURCE&&q.symbol==='XAUUSD'&&q.paperOnly===true&&
 Number.isSafeInteger(q.at)&&Number.isSafeInteger(at)&&q.at<=at&&at-q.at<=NATIVE_DEMO_MAX_AGE&&
 positive(q.bid)&&positive(q.ask)&&q.ask>=q.bid;
}
export function nativeHistory(rows,asOf){
 if(!Array.isArray(rows)||!Number.isSafeInteger(asOf))throw new RangeError('invalid_shared_history');
 const valid=rows.filter(b=>b?.source===NATIVE_DEMO_SOURCE&&b.symbol==='XAUUSD'&&Object.hasOwn(FRAME_MS,b.resolution)&&
  Number.isSafeInteger(b.closedAt)&&b.closedAt<=asOf&&Date.parse(b.bar_at)+FRAME_MS[b.resolution]===b.closedAt&&
  [b.open_price,b.high_price,b.low_price,b.close_price].every(positive)&&
  b.high_price>=Math.max(b.open_price,b.close_price,b.low_price)&&b.low_price<=Math.min(b.open_price,b.close_price));
 // Provider dates are UTC; do not assume an MT5 offset or holiday calendar.
 return {rows:valid,clock:{offsetSeconds:0,regimeFrom:0,source:'provider_utc'},calendar:false,silver:[]};
}
export function prepareNativeDemo({definitions,quote,rows,at}){
 const history=nativeHistory(rows,at),feed=nativeQuoteReady(quote,at);
 return {...preparationStatus(history,at,definitions,feed?quote.at:NaN),marketSource:NATIVE_DEMO_SOURCE,virtual:true};
}
export function createNativeDemo({definitions,capital,at,quote,rows,variant='baseline'}){
 if(!Array.isArray(definitions)||!definitions.length||definitions.some(s=>s.family==='GOLD'))throw new RangeError('select_supported_strategies');
 if(!['baseline','paper_optimized'].includes(variant))throw new RangeError('invalid_paper_variant');
 const preparation=prepareNativeDemo({definitions,quote,rows,at});
 if(!preparation.ready)throw new RangeError('native_demo_feed_or_history_not_ready');
 const state=createArena({ids:definitions.map(s=>s.id),definitions,capital,at});
 state.marketSource=NATIVE_DEMO_SOURCE;
 state.walletType='native_virtual';state.barBasis='provider_bid';
 if(variant==='paper_optimized'){
  state.mode='paper_optimized';state.researchMatchedRisk=true;state.startupPolicy='latest_closed_v1';state.adaptivePolicy='adaptive_v1';
 }
 refreshArenaHistory(state,nativeHistory(rows,at),at);
 return state;
}
export function advanceNativeDemo(state,quote,at,rows){
 if(state?.walletType!=='native_virtual'||state.marketSource!==NATIVE_DEMO_SOURCE)throw new RangeError('invalid_native_demo');
 if(!nativeQuoteReady(quote,at)||quote.at<=state.lastTick)return state;
 if(rows!==undefined)refreshArenaHistory(state,nativeHistory(rows,quote.at),quote.at);
 return advanceArena(state,{at:quote.at,bid:quote.bid,ask:quote.ask});
}
export function nativeDemoSummary(state){
 return {...arenaSummary(state),marketSource:NATIVE_DEMO_SOURCE,walletType:'native_virtual',brokerConnected:false,executionEnabled:false};
}
