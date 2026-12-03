// Shared market observations; never broker bid/ask or live execution credentials.
export const symbols = new Set(['XAUUSD','XAGUSD','EURUSD','GBPUSD','NAS100','SPX500','US30','USDJPY','BTCUSD','ETHUSD']);
export const intervals = new Map([['1m',60000],['5m',300000],['15m',900000],['30m',1800000],['1h',3600000],['4h',14400000],['1d',86400000]]);
const root='https://vembit.com';
export function parseObservation(symbol,q,now=Date.now()){
 if(!symbols.has(symbol)||!Array.isArray(q)||typeof q[0]!=='number'||typeof q[2]!=='number'||!Number.isFinite(q[0])||q[0]<=0||!Number.isSafeInteger(q[2])||q[2]<=0||q[2]>now+5000)throw new RangeError('invalid_observation');
 return {source:'vembit',symbol,price:q[0],t:q[2],fresh:now-q[2]<=60000,priceType:'provider_mark',bid:null,ask:null,executionEnabled:false};
}
export function normalizeCandles(rows,interval,now=Date.now()){
 if(!Array.isArray(rows)||!intervals.has(interval))throw new RangeError('invalid_history');
 const width=intervals.get(interval),seen=new Map();
 for(const x of rows){
  if(![x.t,x.o,x.h,x.l,x.c].every(Number.isFinite)||!Number.isSafeInteger(x.t)||x.t<=0||x.t>now||x.l<=0||x.h<Math.max(x.o,x.c)||x.l>Math.min(x.o,x.c))throw new RangeError('invalid_candle');
  seen.set(x.t,{t:x.t,open:x.o,high:x.h,low:x.l,close:x.c,volume:Number.isFinite(x.v)&&x.v>=0?x.v:null,closed:x.t+width<=now,source:'vembit',priceType:'provider_mark'});
 }
 return [...seen.values()].sort((a,b)=>a.t-b.t);
}
export async function readMarketSnapshot(symbol,{fetcher=fetch}={}){
 if(!symbols.has(symbol))throw new RangeError('invalid_symbol');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),4500);
 let reader;
 try{
  const response=await fetcher(root+'/api/market/stream?s='+encodeURIComponent(symbol),{signal:controller.signal,headers:{Accept:'text/event-stream'},redirect:'error',cache:'no-store'});
  if(!response.ok||!response.body)throw Error('stream_unavailable');
  reader=response.body.getReader();
  const decoder=new TextDecoder();let buffer='';
  while(true){
   const {done,value}=await reader.read();if(done)break;
   buffer+=decoder.decode(value,{stream:true});
   if(buffer.length>262144)throw Error('stream_frame_too_large');
   let lineEnd;
   while((lineEnd=buffer.indexOf('\n'))!==-1){
    const line=buffer.slice(0,lineEnd).trim();buffer=buffer.slice(lineEnd+1);
    if(!line.startsWith('data:'))continue;
    const event=JSON.parse(line.slice(5));
    if(event?.q?.[symbol])return parseObservation(symbol,event.q[symbol]);
   }
  }
  throw Error('stream_empty');
 }finally{clearTimeout(timer);controller.abort();if(reader)await reader.cancel().catch(()=>{});}
}
export async function readHistoryPage(symbol,interval,{end,limit=500,key=process.env.VEMBIT_API_KEY,fetcher=fetch}={}){
 if(!symbols.has(symbol)||!intervals.has(interval)||!Number.isSafeInteger(limit)||limit<1||limit>1000|| (end!==undefined&&(!Number.isSafeInteger(end)||end<=0||end>Date.now()+5000)))throw new RangeError('invalid_history_request');
 if(!key)return {status:'key_required',candles:[],nextEnd:null,complete:false};
 const query=new URLSearchParams({symbol,interval,limit:String(limit)});
 if(end!==undefined)query.set('end',String(end));
 const res=await fetcher(root+'/api/v1/candles?'+query,{headers:{Authorization:'Bearer '+key,Accept:'application/json'},signal:AbortSignal.timeout(6000),redirect:'error',cache:'no-store'});
 if(!res.ok)return {status:'provider_'+res.status,candles:[],nextEnd:null,complete:false};
 const candles=normalizeCandles((await res.json()).candles,interval);
 if(end!==undefined&&candles.some(c=>c.t>=end))throw Error('history_cursor_not_exclusive');
 return {status:candles.length?'ok':'empty',candles,nextEnd:candles[0]?.t??null,complete:false};
}
