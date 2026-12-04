// Server-only market-data adapter. No order, wallet or live broker endpoints.
const BASE='https://api-fxpractice.oanda.com/v3';
const SYMBOLS=Object.freeze({XAUUSD:'XAU_USD',XAGUSD:'XAG_USD',EURUSD:'EUR_USD',GBPUSD:'GBP_USD'});
const FRAMES=Object.freeze({M1:60000,M5:300000,M15:900000,H1:3600000,H4:14400000});
const finite=v=>typeof v==='string'&&v.trim()!==''||typeof v==='number'?Number(v):NaN;
const number=v=>{const n=finite(v);if(!Number.isFinite(n)||n<=0)throw new RangeError('invalid_provider_price');return n};
function instrument(symbol){if(!Object.hasOwn(SYMBOLS,symbol))throw new RangeError('unsupported_symbol');return SYMBOLS[symbol]}
export function normalizePracticeQuote(p,symbol,now=Date.now(),maxAge=45000){
 if(p?.instrument!==instrument(symbol)||(p.tradeable!==undefined?p.tradeable!==true:p.status!=='tradeable'))throw new RangeError('provider_market_closed');
 const at=Date.parse(p.time),bid=number(p.bids?.[0]?.price),ask=number(p.asks?.[0]?.price);
 if(!Number.isFinite(at)||at>now||now-at>maxAge||ask<bid)throw new RangeError('invalid_or_stale_quote');
 return {symbol,at,bid,ask,source:'oanda_practice',paperOnly:true};
}
export function normalizePracticeCandles(data,symbol,frame,asOf){
 const width=FRAMES[frame];
 if(!width||data?.instrument!==instrument(symbol)||data.granularity!==frame||!Array.isArray(data.candles)||!Number.isFinite(asOf))throw new RangeError('invalid_provider_history');
 const rows=[],seen=new Set();
 for(const b of data.candles){
  const at=Date.parse(b.time);
  if(b.complete!==true||!Number.isFinite(at)||at+width>asOf)continue;
  if(seen.has(at))throw new RangeError('duplicate_provider_bar');seen.add(at);
  const o=number(b.bid?.o),h=number(b.bid?.h),l=number(b.bid?.l),c=number(b.bid?.c);
  if(h<Math.max(o,l,c)||l>Math.min(o,c))throw new RangeError('invalid_provider_bar');
  rows.push({symbol,resolution:frame,bar_at:new Date(at).toISOString(),open_price:o,high_price:h,low_price:l,close_price:c,closedAt:at+width,source:'oanda_practice'});
 }
 return rows.sort((a,b)=>a.closedAt-b.closedAt);
}
export function createPracticeMarketData({accountId,token,fetcher=globalThis.fetch,now=Date.now,licensed=false}={}){
 if(licensed!==true)throw new RangeError('provider_usage_not_approved');
 if(typeof token!=='string'||!token.trim()||typeof accountId!=='string'||!/^\d+(?:-\d+)+$/.test(accountId))throw new RangeError('provider_not_configured');
 const account=encodeURIComponent(accountId);
 async function get(path,params){
  const url=BASE+path+'?'+new URLSearchParams(params);
  const response=await fetcher(url,{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw new Error('market_provider_http_'+response.status);
  return response.json();
 }
 return Object.freeze({
  async quote(symbol){
   const data=await get('/accounts/'+account+'/pricing',{instruments:instrument(symbol)});
   const price=data.prices?.find(p=>p.instrument===instrument(symbol));
   return normalizePracticeQuote(price,symbol,now());
  },
  async candles(symbol,frame,count=500){
   if(!Object.hasOwn(FRAMES,frame)||!Number.isInteger(count)||count<1||count>5000)throw new RangeError('invalid_history_request');
   const asOf=now();
   const data=await get('/accounts/'+account+'/instruments/'+instrument(symbol)+'/candles',{granularity:frame,count:String(count),price:'B',smooth:'false',dailyAlignment:'0',alignmentTimezone:'UTC'});
   return normalizePracticeCandles(data,symbol,frame,asOf);
  }
 });
}
