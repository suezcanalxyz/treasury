export function validateBars(input,now=Date.now(),rawOffset=0){
 if(![0,7200].includes(rawOffset))throw new RangeError("Invalid history clock offset");
 const resolution=input.resolution,step=resolution==='M1'?60000:resolution==='M15'?900000:resolution==='H1'?3600000:0;
 if(!step||!Array.isArray(input.bars)||!input.bars.length||input.bars.length>250)throw new RangeError('Invalid bar batch');
 const seen=new Set();
 return input.bars.map(b=>{
  if(!Array.isArray(b)||b.length!==5||!b.every(Number.isFinite))throw new RangeError('Invalid bar');
  const [t,o,h,l,c]=b;
  if(!Number.isSafeInteger(t)||t%step!==0||t<now-95*86400000||t-rawOffset*1000+step>now||l<=0||h<Math.max(o,c,l)||l>Math.min(o,c)||seen.has(t))throw new RangeError('Invalid OHLC or time');
  seen.add(t);return [new Date(t).toISOString(),o,h,l,c];
 });
}
// Caller must authenticate the connection and own a transaction. Serialize uploads per symbol/frame.
export async function storeNativeBars(db,connection,symbol,resolution,bars){
 if(!['XAUUSD','XAGUSD'].includes(symbol)||!['M1','M15','H1'].includes(resolution)||symbol==='XAGUSD'&&resolution!=='M15')throw new RangeError('Invalid native series');
 const silver=symbol==='XAGUSD',table=silver?'treasury.account_external_candle':'treasury.account_candle_archive';
 const symbolClause=silver?" AND a.symbol='XAGUSD'":"",symbolField=silver?",symbol":"",symbolValue=silver?",'XAGUSD'":"",key=silver?"connection_id,symbol,resolution,bar_at":"connection_id,resolution,bar_at";
 await db.query("SELECT pg_advisory_xact_lock(hashtext($1))",['native-candle:'+connection+':'+symbol+':'+resolution]);
 const result=await db.query(`WITH incoming AS (SELECT t::timestamptz t,o,h,l,c FROM jsonb_to_recordset($3::jsonb) AS v(t text,o numeric,h numeric,l numeric,c numeric)),
 compared AS (SELECT v.*,a.bar_at existing, jsonb_build_array(a.open_price,a.high_price,a.low_price,a.close_price) original,jsonb_build_array(v.o,v.h,v.l,v.c) candidate FROM incoming v LEFT JOIN ${table} a ON a.connection_id=$1 AND a.resolution=$2 AND a.bar_at=v.t${symbolClause}),
 conflicts AS (INSERT INTO treasury.account_candle_conflict(connection_id,symbol,resolution,bar_at,original,incoming) SELECT $1,$4,$2,t,original,candidate FROM compared WHERE existing IS NOT NULL AND original IS DISTINCT FROM candidate ON CONFLICT DO NOTHING RETURNING 1),
 inserted AS (INSERT INTO ${table}(connection_id,resolution,bar_at,open_price,high_price,low_price,close_price${symbolField}) SELECT $1,$2,t,o,h,l,c${symbolValue} FROM compared WHERE existing IS NULL ON CONFLICT(${key}) DO NOTHING RETURNING 1)
 SELECT (SELECT count(*)::int FROM inserted) inserted,(SELECT count(*)::int FROM compared WHERE existing IS NOT NULL AND original=candidate) duplicates,(SELECT count(*)::int FROM compared WHERE existing IS NOT NULL AND original IS DISTINCT FROM candidate) conflicts,(SELECT count(*)::int FROM conflicts) new_conflicts`,[connection,resolution,JSON.stringify(bars.map(([t,o,h,l,c])=>({t,o,h,l,c}))),symbol]);
 return result?.rows?.[0]??{inserted:0,duplicates:0,conflicts:0,new_conflicts:0};
}
export async function storeBars(db,connection,resolution,bars){return storeNativeBars(db,connection,'XAUUSD',resolution,bars);}
