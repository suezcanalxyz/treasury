import {randomUUID} from 'node:crypto';
import {persistMinuteCandles} from '../../gold/minute-candles.js';
import {securityHeaders} from '../../gold/auth.js';
import {authorizedFeed,readJsonBody,validateTick,validateFeedMetadata} from '../../gold/feed-policy.js';
import {database} from '../../gold/store.js';

// Store broker history after outages. NEVER advance paper or live execution from backfilled ticks.
export default async function backfill(req,res){
 securityHeaders(res);res.setHeader('Content-Type','application/json');
 if(req.method!=='POST'){res.statusCode=405;return res.end(JSON.stringify({ok:false}));}
 if(!authorizedFeed(req)){res.statusCode=403;return res.end(JSON.stringify({ok:false}));}
 try{
  const body=await readJsonBody(req,100000);
  const info=validateFeedMetadata({...body,state:'connected'});
  if(!Array.isArray(body.ticks)||body.ticks.length<1||body.ticks.length>200)throw new RangeError('batch_size');
  const now=Date.now();
  const entries=body.ticks.map(t=>{
   const item=validateTick({...t,symbol:info.symbol},now,{allowHistorical:true});
   if(now-item.tickAtMs>7*24*3600*1000)throw new RangeError('history_too_old');
   return {symbol:item.symbol,bid:item.bid,ask:item.ask,tickAt:item.tickAt.toISOString()};
  });
  const oldest=Math.min(...entries.map(t=>new Date(t.tickAt).getTime()));
  const newest=Math.max(...entries.map(t=>new Date(t.tickAt).getTime()));
  const client=await database().connect();
  try{
   await client.query('BEGIN');
   const {rowCount}=await client.query(`INSERT INTO treasury.treasury_gold_quote_history (symbol,bid,ask,tick_at)
    SELECT x.symbol,x.bid,x.ask,x."tickAt" FROM jsonb_to_recordset($1::jsonb)
      AS x(symbol text,bid numeric,ask numeric,"tickAt" timestamptz)
    ON CONFLICT(symbol,tick_at) DO NOTHING`,[JSON.stringify(entries)]);
   await persistMinuteCandles(client,entries);
   await client.query('INSERT INTO treasury.treasury_feed_backfill_audit(id,source_id,symbol,observations,oldest_at,newest_at) VALUES($1,$2,$3,$4,$5,$6)',
    [randomUUID(),info.sourceId,info.symbol,entries.length,new Date(oldest),new Date(newest)]);
   await client.query('COMMIT');
   res.end(JSON.stringify({ok:true,received:entries.length,inserted:rowCount,mode:'historical_only'}));
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 }catch(error){res.statusCode=error instanceof RangeError||error instanceof SyntaxError?400:503;
  res.end(JSON.stringify({ok:false,reason:res.statusCode===400?'invalid_backfill':'storage_unavailable'}));}
}
