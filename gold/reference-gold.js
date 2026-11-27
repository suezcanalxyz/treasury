// Informational gold reference: NOT a broker bid/ask, never a trading input.
const endpoint='https://api.gold-api.com/price/XAU';
let cached=null;
let pending=null;
const TTL_MS=15000;
const MAX_SOURCE_AGE_MS=5*60_000;

export function parseGoldReference(data,now=Date.now()){
 const price=Number(data?.price);
 const time=Date.parse(data?.updatedAt||'');
 if(data?.symbol!=='XAU'||data?.currency!=='USD'||!Number.isFinite(price)||
    price<=0||!Number.isFinite(time)||time>now+10000)
   throw new RangeError('invalid_reference_quote');
 return {
  source:'gold-api.com',symbol:'XAU',currency:'USD',unit:'troy_ounce',
  price,updatedAt:new Date(time).toISOString(),
  fresh:now-time<MAX_SOURCE_AGE_MS,
  executable:false,
  label:'Indicative gold reference · NOT an executable broker quote',
 };
}
export async function getGoldReference({force=false}={}){
 const now=Date.now();
 if(!force&&cached&&now-cached.fetchedAt<TTL_MS)
  return {...cached.value,fresh:now-Date.parse(cached.value.updatedAt)<MAX_SOURCE_AGE_MS};
 pending??=(async()=>{
  const res=await fetch(endpoint,{signal:AbortSignal.timeout(3500),headers:{Accept:'application/json'},redirect:'error',cache:'no-store'});
  if(!res.ok)throw Error('reference_provider_unavailable');
  const data=await res.json();
  const value=parseGoldReference(data);
  cached={value,fetchedAt:Date.now()};
  return value;
 })().finally(()=>{pending=null;});
 try{return await pending;}
 catch{
  return cached?{...cached.value,fresh:false,error:'provider_unavailable'}:null;
 }
}
export async function persistGoldReference(db,reference){
 if(!reference?.fresh)return false;
 const observedAt=Date.parse(reference.updatedAt);
 if(!Number.isFinite(observedAt))return false;
 await db.query(`INSERT INTO treasury.treasury_gold_reference_history(source,observed_at,price_usd)
 VALUES ($1,$2,$3) ON CONFLICT(source,observed_at) DO NOTHING`,
 [reference.source,reference.updatedAt,reference.price]);
 return true;
}
export async function loadGoldReferenceHistory(db,limit=500){
 const {rows}=await db.query(`SELECT observed_at,price_usd FROM treasury.treasury_gold_reference_history
 WHERE observed_at>now()-interval '7 days'
 ORDER BY observed_at DESC LIMIT $1`,[Math.min(Math.max(1,limit),500)]);
 return rows.reverse().map(r=>({t:new Date(r.observed_at).getTime(),price:Number(r.price_usd)}))
 .filter(p=>Number.isFinite(p.t)&&Number.isFinite(p.price)&&p.price>0);
}

export async function loadGoldReferenceArchive(db,days,resolution){
 const {rows}=await db.query(`SELECT CASE WHEN $2='M15' THEN date_trunc('hour',observed_at)+make_interval(mins => (extract(minute FROM observed_at)::int/15)*15)
   WHEN $2='M1' THEN date_trunc('minute',observed_at) ELSE date_trunc('hour',observed_at) END AS bucket,
  (array_agg(price_usd ORDER BY observed_at ASC))[1] AS open,
  max(price_usd) AS high,min(price_usd) AS low,
  (array_agg(price_usd ORDER BY observed_at DESC))[1] AS close
  FROM treasury.treasury_gold_reference_history
  WHERE source=$1 AND observed_at>=now()-make_interval(days => $3)
  GROUP BY 1 ORDER BY 1`,['gold-api.com',resolution,days]);
 return rows.map(row=>({t:new Date(row.bucket).getTime(),open:Number(row.open),high:Number(row.high),low:Number(row.low),close:Number(row.close)}));
}
