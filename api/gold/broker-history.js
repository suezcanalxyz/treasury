import {securityHeaders} from '../../gold/auth.js';
import {authorizedFeed,readJsonBody,validateFeedMetadata} from '../../gold/feed-policy.js';
import {database} from '../../gold/store.js';

// Import actual broker M1 OHLC without invoking paper or live order execution.
export function validateBrokerBars(bars,now=Date.now()){
 if(!Array.isArray(bars)||!bars.length||bars.length>250)throw new RangeError('invalid_candle_count');
 const seen=new Set();
 return bars.map(bar=>{
  const t=Date.parse(bar?.bucket||'');
  const o=Number(bar?.open),h=Number(bar?.high),l=Number(bar?.low),c=Number(bar?.close);
  const lastBid=Number(bar?.lastBid??bar.close),lastAsk=Number(bar?.lastAsk??bar.close);
  if(!Number.isFinite(t)||t%60000!==0||t>now+60000||t<now-30*86400000||
   ![o,h,l,c,lastBid,lastAsk].every(v=>Number.isFinite(v)&&v>0)||
   h<Math.max(o,l,c)||l>Math.min(o,h,c)||lastAsk<lastBid||seen.has(t))throw new RangeError('invalid_broker_candle');
  seen.add(t);
  const first=new Date(t).toISOString(),last=new Date(t+59999).toISOString();
  return {bucket:first,open:o,high:h,low:l,close:c,lastBid,lastAsk,first,last};
 });
}
export default async function brokerHistory(req,res){
 securityHeaders(res);res.setHeader('Content-Type','application/json');
 if(req.method!=='POST'){res.statusCode=405;return res.end(JSON.stringify({ok:false}));}
 if(!authorizedFeed(req)){res.statusCode=403;return res.end(JSON.stringify({ok:false}));}
 try{
  const body=await readJsonBody(req,150000);
  const feed=validateFeedMetadata({...body,state:'connected'});
  const bars=validateBrokerBars(body.bars);
  const db=database();
  const {rowCount}=await db.query(`INSERT INTO treasury.treasury_gold_candle_1m AS target
   (symbol,bucket,open_mid,high_mid,low_mid,close_mid,first_tick_at,last_tick_at,last_bid,last_ask)
   SELECT $1,x.bucket,x.open,x.high,x.low,x.close,x.first,x.last,x."lastBid",x."lastAsk"
   FROM jsonb_to_recordset($2::jsonb) AS x(bucket timestamptz,open numeric,high numeric,low numeric,close numeric,
     first timestamptz,last timestamptz,"lastBid" numeric,"lastAsk" numeric)
   ON CONFLICT(symbol,bucket) DO UPDATE SET
   open_mid=excluded.open_mid,high_mid=GREATEST(target.high_mid,excluded.high_mid),
   low_mid=LEAST(target.low_mid,excluded.low_mid),close_mid=excluded.close_mid,
   first_tick_at=LEAST(target.first_tick_at,excluded.first_tick_at),
   last_tick_at=GREATEST(target.last_tick_at,excluded.last_tick_at),
   last_bid=excluded.last_bid,last_ask=excluded.last_ask`,[feed.symbol,JSON.stringify(bars)]);
  return res.end(JSON.stringify({ok:true,stored:rowCount,mode:'broker_history_only',symbol:feed.symbol}));
 }catch(error){
  res.statusCode=error instanceof RangeError||error instanceof SyntaxError?422:503;
  return res.end(JSON.stringify({ok:false,error:res.statusCode===422?'invalid_broker_history':'storage_unavailable'}));
 }
}
