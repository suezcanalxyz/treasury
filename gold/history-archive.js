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
export async function storeBars(db,connection,resolution,bars){
 await db.query(`INSERT INTO treasury.account_candle_archive(connection_id,resolution,bar_at,open_price,high_price,low_price,close_price)
 SELECT $1,$2,t::timestamptz,o,h,l,c FROM jsonb_to_recordset($3::jsonb) AS v(t text,o numeric,h numeric,l numeric,c numeric)
 ON CONFLICT(connection_id,resolution,bar_at) DO UPDATE SET open_price=excluded.open_price,high_price=excluded.high_price,low_price=excluded.low_price,close_price=excluded.close_price,received_at=now() WHERE (treasury.account_candle_archive.open_price,treasury.account_candle_archive.high_price,treasury.account_candle_archive.low_price,treasury.account_candle_archive.close_price) IS DISTINCT FROM (excluded.open_price,excluded.high_price,excluded.low_price,excluded.close_price)`,
 [connection,resolution,JSON.stringify(bars.map(([t,o,h,l,c])=>({t,o,h,l,c})))]);
}
