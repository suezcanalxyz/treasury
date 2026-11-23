// Historical COMEX gold futures (GC=F) display only: NOT XAU/USD spot nor broker executable.
const URL='https://query1.finance.yahoo.com/v8/finance/chart/GC=F?range=5d&interval=5m';
let latest=null,ongoing=null;
const refreshInterval=60_000;
const valid=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
export function parseFuturesHistory(json, now=Date.now()){
 const result=json?.chart?.result?.[0];
 if(result?.meta?.symbol!=='GC=F'||result?.meta?.instrumentType!=='FUTURE')throw new RangeError('not_comex_futures');
 const stamps=result.timestamp,values=result.indicators?.quote?.[0];
 if(!Array.isArray(stamps)||!values||stamps.length>2000)throw new RangeError('invalid_futures_history');
 const candles=[];
 for(let i=0;i<stamps.length;i++){
  const t=Number(stamps[i])*1000;
  const o=values.open?.[i],h=values.high?.[i],l=values.low?.[i],c=values.close?.[i];
  if(!Number.isFinite(t)||t>now+300000||t<now-8*86400000||
    ![o,h,l,c].every(valid)||h<Math.max(o,l,c)||l>Math.min(o,h,c))continue;
  candles.push({t,open:o,high:h,low:l,close:c});
 }
 if(!candles.length)throw new RangeError('empty_futures_history');
 return {symbol:'GC=F',source:'Yahoo Finance chart · COMEX gold futures',asset:'COMEX_GOLD_FUTURES',
  executable:false,intervalMinutes:5,candles:candles.sort((a,b)=>a.t-b.t)};
}
export async function fetchFuturesHistory({force=false}={}){
 if(!force&&latest&&Date.now()-latest.at<refreshInterval)return latest.data;
 ongoing??=(async()=>{
  const response=await fetch(URL,{signal:AbortSignal.timeout(4500),headers:{Accept:'application/json','User-Agent':'Treasury/1.0'},redirect:'error',cache:'no-store'});
  if(!response.ok)throw new Error('comex_history_provider_unavailable');
  const value=parseFuturesHistory(await response.json());
  latest={at:Date.now(),data:value};
  return value;
 })().finally(()=>{ongoing=null});
 try{return await ongoing;}catch{return latest?.data||null;}
}
export async function persistFuturesHistory(db,candles){
 const samples=(candles||[]).slice(-1600);
 if(!samples.length)return 0;
 const rows=samples.map(c=>({bucket:new Date(c.t).toISOString(),open:c.open,high:c.high,low:c.low,close:c.close}));
 const result=await db.query(`INSERT INTO treasury.treasury_public_gold_futures_5m
  (source,symbol,bucket,open_usd,high_usd,low_usd,close_usd)
  SELECT 'yahoo_gc_futures','GC=F',x.bucket,x.open,x.high,x.low,x.close
  FROM jsonb_to_recordset($1::jsonb) AS x(bucket timestamptz,open numeric,high numeric,low numeric,close numeric)
  ON CONFLICT (source,symbol,bucket) DO UPDATE
  SET open_usd=excluded.open_usd,high_usd=excluded.high_usd,low_usd=excluded.low_usd,close_usd=excluded.close_usd`,[JSON.stringify(rows)]);
 return result.rowCount;
}
export async function loadFuturesHistory(db,limit=1500){
 const {rows}=await db.query(`SELECT bucket,open_usd,high_usd,low_usd,close_usd
  FROM (SELECT bucket,open_usd,high_usd,low_usd,close_usd
   FROM treasury.treasury_public_gold_futures_5m
   WHERE bucket > now()- interval '7 days' ORDER BY bucket DESC LIMIT $1) recent
  ORDER BY bucket ASC`,[Math.min(Math.max(1,limit),1600)]);
 return rows.map(r=>({t:new Date(r.bucket).getTime(),open:Number(r.open_usd),
  high:Number(r.high_usd),low:Number(r.low_usd),close:Number(r.close_usd)}));
}
