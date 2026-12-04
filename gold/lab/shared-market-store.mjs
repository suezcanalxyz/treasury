import {NATIVE_DEMO_SOURCE,nativeQuoteReady,nativeHistory} from './native-demo.mjs';
const SYMBOL='XAUUSD';
const SOURCE=NATIVE_DEMO_SOURCE;
const epoch=value=>value instanceof Date?value.getTime():Date.parse(value);
const quoteFrom=r=>r?{source:r.source,symbol:r.symbol,at:epoch(r.observed_at),bid:Number(r.bid),ask:Number(r.ask),paperOnly:true}:null;
const candleFrom=r=>({source:r.source,symbol:r.symbol,resolution:r.resolution,bar_at:new Date(r.bar_at).toISOString(),closedAt:epoch(r.closed_at),open_price:Number(r.open_price),high_price:Number(r.high_price),low_price:Number(r.low_price),close_price:Number(r.close_price)});

export async function persistSharedQuote(db,quote,at=Date.now()){
 if(!nativeQuoteReady(quote,at))throw new RangeError('invalid_shared_quote');
 const r=await db.query('INSERT INTO treasury.shared_market_quote(source,symbol,observed_at,bid,ask) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',[SOURCE,SYMBOL,new Date(quote.at),quote.bid,quote.ask]);
 return r.rowCount===1;
}
export async function persistSharedCandles(db,rows,at=Date.now()){
 const {rows:valid}=nativeHistory(rows,at);
 if(valid.length!==rows.length)throw new RangeError('invalid_shared_candles');
 if(!valid.length)return 0;
 const r=await db.query(`INSERT INTO treasury.shared_market_candle(source,symbol,resolution,bar_at,closed_at,open_price,high_price,low_price,close_price)
 SELECT $1,$2,x.resolution,x.bar_at,to_timestamp(x."closedAt"/1000.0),x.open_price,x.high_price,x.low_price,x.close_price
 FROM jsonb_to_recordset($3::jsonb) AS x(resolution text,bar_at timestamptz,"closedAt" bigint,open_price numeric,high_price numeric,low_price numeric,close_price numeric)
 ON CONFLICT DO NOTHING`,[SOURCE,SYMBOL,JSON.stringify(valid)]);
 return r.rowCount;
}
export async function latestSharedQuote(db,at){
 const {rows:[row]}=await db.query('SELECT source,symbol,observed_at,bid,ask FROM treasury.shared_market_quote WHERE source=$1 AND symbol=$2 AND observed_at<=$3 AND received_at<=$3 ORDER BY observed_at DESC LIMIT 1',[SOURCE,SYMBOL,new Date(at)]);
 return quoteFrom(row);
}
export async function sharedHistory(db,at){
 const {rows}=await db.query(`SELECT source,symbol,resolution,bar_at,closed_at,open_price,high_price,low_price,close_price
 FROM treasury.shared_market_candle WHERE source=$1 AND symbol=$2 AND received_at<=$3 AND closed_at<=$3
 AND bar_at>=$3::timestamptz-CASE resolution WHEN 'M1' THEN interval '7 days' WHEN 'M15' THEN interval '30 days' ELSE interval '45 days' END
 ORDER BY bar_at`,[SOURCE,SYMBOL,new Date(at)]);
 return rows.map(candleFrom);
}
export async function sharedQuotesAfter(db,after,at,limit=500){
 const {rows}=await db.query('SELECT source,symbol,observed_at,bid,ask FROM treasury.shared_market_quote WHERE source=$1 AND symbol=$2 AND observed_at>$3 AND observed_at<=$4 AND received_at<=$4 ORDER BY observed_at LIMIT $5',[SOURCE,SYMBOL,new Date(after),new Date(at),Math.min(2500,Math.max(1,limit))]);
 return rows.map(quoteFrom);
}
