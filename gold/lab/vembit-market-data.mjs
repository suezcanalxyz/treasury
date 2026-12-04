// Vembit public price stream and read-only OHLCV history.
// Price observations are MARKS, not bid/ask. Never forward them to the
// existing bid/ask Arena or silently manufacture a zero spread.
const ROOT='https://vembit.com';
const SYMBOLS=new Set(['XAUUSD','XAGUSD','EURUSD','GBPUSD','NAS100','SPX500','US30']);
const FRAMES={ '1m':60000,'3m':180000,'5m':300000,'15m':900000,'30m':1800000,'1h':3600000,'2h':7200000,'4h':14400000,'12h':43200000,'1d':86400000 };
const price=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const allowed=s=>{if(!SYMBOLS.has(s))throw new RangeError('unsupported_symbol');return s};
export function decodeVembitEvent(data,requested,now=Date.now(),maxAge=15000){
 const out=[];
 if(!data?.q||typeof data.q!=='object'||Array.isArray(data.q))return out;
 for(const [symbol,q] of Object.entries(data.q)){
  if(!requested.includes(symbol)||!SYMBOLS.has(symbol)||!Array.isArray(q))continue;
  const [mark,,at]=q;
  if(!price(mark)||!Number.isSafeInteger(at)||at>now||now-at>maxAge)continue;
  out.push({source:'vembit',symbol,at,mark,priceBasis:'provider_mark',bidAskVerified:false});
 }
 return out;
}
export function normalizeVembitCandles(data,symbol,interval,asOf){
 allowed(symbol);const width=FRAMES[interval];
 if(!width||!Array.isArray(data?.candles)||!Number.isSafeInteger(asOf))throw new RangeError('invalid_history');
 const rows=[],seen=new Set();let rejected=0;
 for(const b of data.candles){
  if(!Number.isSafeInteger(b?.t)||b.t%width||!price(b.o)||!price(b.h)||!price(b.l)||!price(b.c)||b.h<Math.max(b.o,b.l,b.c)||b.l>Math.min(b.o,b.c)){rejected++;continue;}
  if(b.t+width>asOf)continue;
  if(seen.has(b.t))throw new RangeError('duplicate_history');seen.add(b.t);
  rows.push({source:'vembit',symbol,interval,t:b.t,closedAt:b.t+width,o:b.o,h:b.h,l:b.l,c:b.c,volume:Number.isFinite(b.v)&&b.v>=0?b.v:null,priceBasis:'provider_mark'});
 }
 return {rows:rows.sort((a,b)=>a.t-b.t),rejected};
}
// Handles split UTF-8 chunks, CRLF, multiple data lines and heartbeat comments.
export async function* readVembitSSE(body,{symbols,now=Date.now,maxAge=15000}){
 const decoder=new TextDecoder(),latest=new Map();let buf='',lines=[];
 for await(const chunk of body){
  buf+=decoder.decode(chunk,{stream:true});
  if(buf.length>1024*1024)throw Error('stream_frame_too_large');
  let i;
  while((i=buf.indexOf('\n'))!==-1){
   const line=buf.slice(0,i).replace(/\r$/,'');buf=buf.slice(i+1);
   if(line===''){
    const raw=lines.join('\n');lines=[];
    if(!raw)continue;
    let data;try{data=JSON.parse(raw)}catch{continue}
    for(const q of decodeVembitEvent(data,symbols,now(),maxAge)){
     if(q.at<=(latest.get(q.symbol)??-Infinity))continue;
     latest.set(q.symbol,q.at);yield q;
    }
   }else if(line.startsWith('data:')){lines.push(line.slice(5).replace(/^ /,''));if(lines.reduce((n,x)=>n+x.length,0)>1024*1024)throw Error('stream_event_too_large');}
  }
 }
}
export function createVembitMarketData({readToken,fetcher=globalThis.fetch,now=Date.now}={}){
 async function history(symbol,interval,limit=500,end){
  allowed(symbol);
  if(!FRAMES[interval]||!Number.isInteger(limit)||limit<1||limit>1000||end!==undefined&&!Number.isSafeInteger(end))throw new RangeError('invalid_history_request');
  if(typeof readToken!=='string'||!readToken.trim())throw Error('read_token_required');
  const asOf=now(),params=new URLSearchParams({symbol,interval,limit:String(limit)});
  if(end!==undefined)params.set('end',String(end));
  const res=await fetcher(ROOT+'/api/v1/candles?'+params,{method:'GET',headers:{Authorization:'Bearer '+readToken,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!res.ok)throw Error('vembit_http_'+res.status);
  const out=normalizeVembitCandles(await res.json(),symbol,interval,asOf);
  if(end!==undefined&&out.rows.some(b=>b.t>=end))throw Error('invalid_history_cursor');
  return out;
 }
 async function* stream(symbols,{signal}={}){
  if(!Array.isArray(symbols)||!symbols.length||new Set(symbols).size!==symbols.length)throw new RangeError('invalid_symbols');
  symbols.forEach(allowed);
  const res=await fetcher(ROOT+'/api/market/stream?'+new URLSearchParams({s:symbols.join(',')}),{method:'GET',headers:{Accept:'text/event-stream'},redirect:'error',signal});
  if(!res.ok||!res.body||!res.headers.get('content-type')?.includes('text/event-stream'))throw Error('vembit_stream_unavailable');
  yield* readVembitSSE(res.body,{symbols,now});
 }
 return Object.freeze({history,stream});
}
