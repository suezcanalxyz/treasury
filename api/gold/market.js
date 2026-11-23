import {securityHeaders,adminSubjectForRequest} from '../../gold/auth.js';
import {database} from '../../gold/store.js';
import {getGoldReference,persistGoldReference,loadGoldReferenceHistory} from '../../gold/reference-gold.js';
import {fetchFuturesHistory,persistFuturesHistory,loadFuturesHistory} from '../../gold/futures-history.js';

// Authenticated near-real-time dashboard snapshot. No API key or broker credential in response.
export default async function market(req,res){
 securityHeaders(res);
 res.setHeader('Content-Type','application/json');
 if(req.method!=='GET'){res.statusCode=405;return res.end(JSON.stringify({ok:false}));}
 if(!adminSubjectForRequest(req)){res.statusCode=401;return res.end(JSON.stringify({ok:false}));}
 let reference=null,futures=null;
 try{
  // Public reference is display-only. It never supplies a synthetic bid/ask or feeds the paper engine.
  [reference,futures]=await Promise.all([getGoldReference(),fetchFuturesHistory()]);
  const db=database();
  if(futures?.candles?.length)await persistFuturesHistory(db,futures.candles).catch(()=>{});
  if(reference?.fresh)await persistGoldReference(db,reference).catch(error=>
    console.warn('Reference history write unavailable',error?.code||error?.name));
  const [{rows:quotes},{rows:history},{rows:feeds},referenceHistory,futuresHistory]=await Promise.all([
   db.query('SELECT symbol,bid,ask,tick_at,received_at FROM treasury.treasury_gold_quote WHERE singleton=true'),
   db.query('SELECT symbol,last_bid AS bid,last_ask AS ask,last_tick_at AS tick_at FROM (SELECT symbol,last_bid,last_ask,last_tick_at FROM treasury.treasury_gold_candle_1m WHERE bucket>now()-interval \'7 days\' ORDER BY bucket DESC LIMIT 500) AS recent ORDER BY last_tick_at ASC'),
   db.query('SELECT source_id,symbol,state,last_tick_at,last_heartbeat_at,environment FROM treasury.treasury_feed_health ORDER BY last_heartbeat_at DESC LIMIT 1'),
   loadGoldReferenceHistory(db),
   loadFuturesHistory(db).catch(()=>futures?.candles||[]),
  ]);
  const quote=quotes[0];
  const freshness=quote && Date.now()-new Date(quote.tick_at).getTime()<60000;
  const feed=feeds[0]||null;
  const heartbeatFresh=Boolean(feed?.last_heartbeat_at&&Date.now()-new Date(feed.last_heartbeat_at).getTime()<45000);
  const points=history.map(x=>({t:new Date(x.tick_at).getTime(),bid:Number(x.bid),ask:Number(x.ask)}))
    .filter(x=>Number.isFinite(x.t)&&Number.isFinite(x.bid)&&Number.isFinite(x.ask)&&x.bid>0&&x.ask>=x.bid);
  const executable=Boolean(quote&&freshness&&heartbeatFresh&&feed?.state==='connected');
  const shownSource=executable?'broker':reference?.fresh?'reference':'none';
  if(reference?.fresh&&Number.isFinite(Date.parse(reference.updatedAt))&&!referenceHistory.some(p=>p.t===Date.parse(reference.updatedAt)))
    referenceHistory.push({t:Date.parse(reference.updatedAt),price:reference.price});
  return res.end(JSON.stringify({ok:true,displaySource:shownSource,reference,
    futuresCandles:futuresHistory,futuresSource:'COMEX GC=F futures · not XAU/USD spot',
    referencePoints:referenceHistory,executionEnabled:false,quote:quote?{
   symbol:quote.symbol,bid:Number(quote.bid),ask:Number(quote.ask),tickAt:new Date(quote.tick_at).toISOString(),
   fresh:Boolean(freshness),
  }:null,points,feed:feed?{sourceId:feed.source_id,symbol:feed.symbol,state:feed.state,
   environment:feed.environment,heartbeatFresh,quoteFresh:Boolean(freshness)}:null}));
 }catch(error){
  console.warn('Treasury market snapshot unavailable',error?.code||error?.name);
  if(reference||futures){
    const t=Date.parse(reference?.updatedAt||'');
    return res.end(JSON.stringify({ok:true,displaySource:reference?.fresh?'reference':'none',
      reference,futuresCandles:futures?.candles||[],futuresSource:'COMEX GC=F futures · not XAU/USD spot',referencePoints:Number.isFinite(t)?[{t,price:reference.price}]:[],
      executionEnabled:false,quote:null,points:[],feed:null,
      warning:'broker_storage_unavailable'}));
  }
  res.statusCode=503;return res.end(JSON.stringify({ok:false,error:'market_snapshot_unavailable'}));
 }
}
