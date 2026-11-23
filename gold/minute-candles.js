// Broker-derived 1-minute OHLC. Only authenticated MT5 ticks may reach this adapter.
export function aggregateMinuteCandles(records){
 const byBucket=new Map();
 for(const value of records||[]){
  const symbol=value.symbol,ms=new Date(value.tickAt).getTime();
  const bid=Number(value.bid),ask=Number(value.ask);
  if(typeof symbol!=='string'||!Number.isFinite(ms)||!Number.isFinite(bid)||!Number.isFinite(ask)||
    bid<=0||ask<bid)throw new RangeError('invalid_candle_input');
  const bucket=new Date(Math.floor(ms/60000)*60000).toISOString();
  const key=symbol+':'+bucket,mid=(bid+ask)/2;
  let candle=byBucket.get(key);
  if(!candle){
   candle={symbol,bucket,open_mid:mid,high_mid:mid,low_mid:mid,close_mid:mid,
    first_tick_at:new Date(ms).toISOString(),last_tick_at:new Date(ms).toISOString(),
    last_bid:bid,last_ask:ask};
   byBucket.set(key,candle);
  }else{
   candle.high_mid=Math.max(candle.high_mid,mid);
   candle.low_mid=Math.min(candle.low_mid,mid);
   if(ms<new Date(candle.first_tick_at).getTime()){
    candle.first_tick_at=new Date(ms).toISOString();candle.open_mid=mid;
   }
   if(ms>=new Date(candle.last_tick_at).getTime()){
    candle.last_tick_at=new Date(ms).toISOString();candle.close_mid=mid;
    candle.last_bid=bid;candle.last_ask=ask;
   }
  }
 }
 return [...byBucket.values()].sort((a,b)=>a.bucket.localeCompare(b.bucket));
}
export const UPSERT_MINUTE_CANDLE=`
 INSERT INTO treasury.treasury_gold_candle_1m AS target
 (symbol,bucket,open_mid,high_mid,low_mid,close_mid,first_tick_at,last_tick_at,last_bid,last_ask)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
 ON CONFLICT(symbol,bucket) DO UPDATE SET
 open_mid=CASE WHEN excluded.first_tick_at<target.first_tick_at THEN excluded.open_mid ELSE target.open_mid END,
 high_mid=GREATEST(target.high_mid,excluded.high_mid),
 low_mid=LEAST(target.low_mid,excluded.low_mid),
 close_mid=CASE WHEN excluded.last_tick_at>=target.last_tick_at THEN excluded.close_mid ELSE target.close_mid END,
 first_tick_at=LEAST(target.first_tick_at,excluded.first_tick_at),
 last_tick_at=GREATEST(target.last_tick_at,excluded.last_tick_at),
 last_bid=CASE WHEN excluded.last_tick_at>=target.last_tick_at THEN excluded.last_bid ELSE target.last_bid END,
 last_ask=CASE WHEN excluded.last_tick_at>=target.last_tick_at THEN excluded.last_ask ELSE target.last_ask END
`;
export async function persistMinuteCandles(db,records){
 const candles=aggregateMinuteCandles(records);
 for(const c of candles){
  await db.query(UPSERT_MINUTE_CANDLE,[c.symbol,c.bucket,c.open_mid,c.high_mid,c.low_mid,c.close_mid,
   c.first_tick_at,c.last_tick_at,c.last_bid,c.last_ask]);
 }
 return candles.length;
}
