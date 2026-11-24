import {securityHeaders,adminSubjectForRequest} from '../../gold/auth.js';
import {database} from '../../gold/store.js';
import {getGoldReference,persistGoldReference,loadGoldReferenceHistory} from '../../gold/reference-gold.js';

// Authenticated near-real-time dashboard snapshot. No API key or broker credential in response.
export default async function market(req,res){
 securityHeaders(res);
 res.setHeader('Content-Type','application/json');
 if(req.method!=='GET'){res.statusCode=405;return res.end(JSON.stringify({ok:false}));}
 const subject=adminSubjectForRequest(req);
 if(!subject){res.statusCode=401;return res.end(JSON.stringify({ok:false}));}
 let reference=null;
 try{
  const db=database();
  const fast=new URL(req.url||'/api/gold/market','https://treasury.suezcanal.xyz').searchParams.has('fast');
  const [{rows:quotes},{rows:history},{rows:feeds}]=await Promise.all([
   db.query('SELECT symbol,bid,ask,tick_at,received_at FROM treasury.treasury_gold_quote WHERE singleton=true'),
   db.query(`SELECT * FROM (SELECT bucket,last_tick_at AS tick_at,last_bid AS bid,last_ask AS ask,open_mid,high_mid,low_mid,close_mid FROM treasury.treasury_gold_candle_1m WHERE symbol=(SELECT symbol FROM treasury.treasury_gold_quote WHERE singleton=true) AND bucket>now()-interval '7 days' ORDER BY bucket DESC LIMIT $1) AS recent ORDER BY bucket`,[fast?2:500]),
   db.query(`SELECT f.source_id,f.symbol,f.state,f.last_tick_at,f.last_heartbeat_at,f.environment,f.broker_server,
    CASE WHEN EXISTS(SELECT 1 FROM treasury.treasury_mt5_connection c WHERE c.author_subject=$1 AND c.account_login=f.account_login AND c.broker_server=f.broker_server AND c.environment=f.environment AND c.status='verified_readonly' AND c.device_id IS NULL) THEN to_jsonb(f)->'wallet_snapshot' END AS wallet,
    to_jsonb(f)->>'wallet_observed_at' AS wallet_at FROM treasury.treasury_feed_health f ORDER BY last_heartbeat_at DESC LIMIT 1`,[subject]),
  ]);
  const {rows:accounts}=await db.query(`SELECT c.id,c.environment,c.broker_server,c.status,right(c.account_login,4) AS account_suffix,CASE WHEN c.device_id IS NOT NULL THEN CASE WHEN d.revoked_at IS NULL AND d.paired_at IS NOT NULL AND c.wallet_observed_at>now()-interval '45 seconds' THEN 'connected' ELSE 'disconnected' END ELSE f.state END AS state,CASE WHEN c.device_id IS NOT NULL THEN c.wallet_observed_at ELSE f.last_heartbeat_at END AS last_heartbeat_at,
    CASE WHEN c.device_id IS NOT NULL THEN CASE WHEN d.revoked_at IS NULL AND d.paired_at IS NOT NULL AND c.status='verified_readonly' AND c.wallet_observed_at>now()-interval '45 seconds' THEN c.wallet_snapshot END WHEN c.status='verified_readonly' AND f.state='connected' AND f.last_heartbeat_at>now()-interval '45 seconds' AND (to_jsonb(f)->>'wallet_observed_at')::timestamptz>now()-interval '45 seconds' THEN to_jsonb(f)->'wallet_snapshot' END AS wallet
    FROM treasury.treasury_mt5_connection c LEFT JOIN treasury.treasury_mt5_device d ON d.id=c.device_id AND d.author_subject=c.author_subject LEFT JOIN LATERAL (SELECT * FROM treasury.treasury_feed_health f WHERE f.account_login=c.account_login AND f.broker_server=c.broker_server AND f.environment=c.environment ORDER BY f.last_heartbeat_at DESC LIMIT 1) f ON true WHERE c.author_subject=$1 AND c.status<>'revoked' ORDER BY c.created_at DESC LIMIT 20`,[subject]);
  const quote=quotes[0];
  const freshness=quote && Date.now()-new Date(quote.tick_at).getTime()<60000;
  const feed=feeds[0]||null;
  const heartbeatFresh=Boolean(feed?.last_heartbeat_at&&Date.now()-new Date(feed.last_heartbeat_at).getTime()<45000);
  const points=history.map(x=>({bucket:new Date(x.bucket).getTime(),t:new Date(x.tick_at).getTime(),bid:Number(x.bid),ask:Number(x.ask),open:Number(x.open_mid),high:Number(x.high_mid),low:Number(x.low_mid),close:Number(x.close_mid)}))
    .filter(x=>Number.isFinite(x.t)&&Number.isFinite(x.bid)&&Number.isFinite(x.ask)&&x.bid>0&&x.ask>=x.bid);
  const executable=Boolean(quote&&freshness&&heartbeatFresh&&feed?.state==='connected');
  let referenceHistory=[];
  let recentTicks=[];
  if(!fast){
    const {rows}=await db.query(`SELECT bid,ask,tick_at FROM treasury.treasury_gold_quote_history WHERE symbol=$1 AND tick_at>now()-interval '5 minutes' ORDER BY tick_at DESC LIMIT 3000`,[quote?.symbol||'XAUUSD']);
    recentTicks=rows.reverse().map(x=>({t:new Date(x.tick_at).getTime(),bid:Number(x.bid),ask:Number(x.ask)}));
  }
  // External reference must never block the fresh broker path.
  if(!executable){reference=await getGoldReference();if(!fast){referenceHistory=await loadGoldReferenceHistory(db);if(reference?.fresh)await persistGoldReference(db,reference).catch(()=>{});}}
  const shownSource=executable?'broker':reference?.fresh?'reference':'none';
  if(reference?.fresh&&Number.isFinite(Date.parse(reference.updatedAt))&&!referenceHistory.some(p=>p.t===Date.parse(reference.updatedAt)))
    referenceHistory.push({t:Date.parse(reference.updatedAt),price:reference.price});
  return res.end(JSON.stringify({ok:true,displaySource:shownSource,reference,
    referencePoints:referenceHistory,recentTicks,accounts,partial:fast,executionEnabled:false,quote:quote?{
   symbol:quote.symbol,bid:Number(quote.bid),ask:Number(quote.ask),tickAt:new Date(quote.tick_at).toISOString(),
   fresh:Boolean(freshness),ageMs:Math.max(0,Date.now()-new Date(quote.tick_at).getTime()),
  }:null,points,feed:feed?{sourceId:feed.source_id,symbol:feed.symbol,state:feed.state,
   environment:feed.environment,brokerServer:feed.broker_server,heartbeatFresh,quoteFresh:Boolean(freshness),wallet:heartbeatFresh&&feed.state==='connected'&&Date.now()-Date.parse(feed.wallet_at)<45000?feed.wallet:null}:null}));
 }catch(error){
  console.warn('Treasury market snapshot unavailable',error?.code||error?.name);
  if(reference){
    const t=Date.parse(reference.updatedAt);
    return res.end(JSON.stringify({ok:true,displaySource:reference.fresh?'reference':'none',
      reference,referencePoints:Number.isFinite(t)?[{t,price:reference.price}]:[],
      executionEnabled:false,quote:null,points:[],feed:null,
      warning:'broker_storage_unavailable'}));
  }
  res.statusCode=503;return res.end(JSON.stringify({ok:false,error:'market_snapshot_unavailable'}));
 }
}
