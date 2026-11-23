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
  const tickVolume=bar?.tickVolume==null?null:Number(bar.tickVolume);
  const spreadPoints=bar?.spreadPoints==null?null:Number(bar.spreadPoints);
  if(!Number.isFinite(t)||t%60000!==0||t>now+60000||t<now-30*86400000||
   ![o,h,l,c].every(v=>Number.isFinite(v)&&v>0)||
   h<Math.max(o,l,c)||l>Math.min(o,h,c)||
   (tickVolume!==null&&(!Number.isSafeInteger(tickVolume)||tickVolume<0))||
   (spreadPoints!==null&&(!Number.isSafeInteger(spreadPoints)||spreadPoints<0))||seen.has(t))throw new RangeError('invalid_broker_candle');
  seen.add(t);
  return {bucket:new Date(t).toISOString(),open:o,high:h,low:l,close:c,tickVolume,spreadPoints};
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
  const {rowCount}=await db.query(`INSERT INTO treasury.treasury_mt5_broker_bar_1m AS dest
   (broker_server,account_login,symbol,bucket,open_value,high_value,low_value,close_value,tick_volume,spread_points)
   SELECT $1,$2,$3,x.bucket,x.open,x.high,x.low,x.close,x."tickVolume",x."spreadPoints"
   FROM jsonb_to_recordset($4::jsonb) AS x(bucket timestamptz,open numeric,high numeric,low numeric,close numeric,
      "tickVolume" bigint,"spreadPoints" integer)
   ON CONFLICT(broker_server,account_login,symbol,bucket) DO UPDATE SET
   open_value=excluded.open_value,high_value=excluded.high_value,low_value=excluded.low_value,
   close_value=excluded.close_value,tick_volume=excluded.tick_volume,spread_points=excluded.spread_points`,
   [feed.brokerServer,feed.accountLogin,feed.symbol,JSON.stringify(bars)]);
  return res.end(JSON.stringify({ok:true,stored:rowCount,mode:'broker_history_only',symbol:feed.symbol}));
 }catch(error){
  res.statusCode=error instanceof RangeError||error instanceof SyntaxError?422:503;
  return res.end(JSON.stringify({ok:false,error:res.statusCode===422?'invalid_broker_history':'storage_unavailable'}));
 }
}
