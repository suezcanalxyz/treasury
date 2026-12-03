import {securityHeaders,workspaceSubjectForRequest} from '../../gold/auth.js';
import {readMarketSnapshot,readHistoryPage,symbols,intervals} from '../../gold/shared-market.js';
import {database} from '../../gold/store.js';
import {getGoldReference,persistGoldReference,loadGoldReferenceHistory} from '../../gold/reference-gold.js';

// Authenticated near-real-time dashboard snapshot. No API key or broker credential in response.
export default async function market(req,res){
 securityHeaders(res);
 res.setHeader('Content-Type','application/json');
 if(req.method!=='GET'){res.statusCode=405;return res.end(JSON.stringify({ok:false}));}
 const subject=await workspaceSubjectForRequest(req);
 if(!subject){res.statusCode=401;return res.end(JSON.stringify({ok:false}));}
 let reference=null;
 try{
  const params=new URL(req.url||'/api/gold/market','https://treasury.suezcanal.xyz').searchParams;
  if(params.get('source')==='shared'){
   const symbol=params.get('symbol')||'XAUUSD',interval=params.get('interval')||'1m';
   const rawEnd=params.get('end'),end=rawEnd===null?undefined:Number(rawEnd),limit=Number(params.get('limit')||500);
   if(!symbols.has(symbol)||!intervals.has(interval)||!Number.isSafeInteger(limit)||limit<1||limit>1000||(end!==undefined&&(!Number.isSafeInteger(end)||end<=0||end>Date.now()+5000))){
    res.statusCode=400;return res.end(JSON.stringify({ok:false,error:'invalid_market_request'}));
   }
   res.setHeader('Cache-Control','private, no-store');
   const [live,history]=await Promise.allSettled([
    end===undefined?readMarketSnapshot(symbol):Promise.resolve(null),
    params.has('fast')?Promise.resolve({status:'not_requested',candles:[],nextEnd:null,complete:false}):readHistoryPage(symbol,interval,{end,limit})
   ]);
   const observation=live.status==='fulfilled'?live.value:null;
   const page=history.status==='fulfilled'?history.value:{status:'unavailable',candles:[],nextEnd:null,complete:false};
   return res.end(JSON.stringify({ok:Boolean(observation||page.candles.length),displaySource:'shared',source:'vembit',symbol,interval,observation,points:page.candles,historyStatus:page.status,nextEnd:page.nextEnd,historyComplete:false,executionEnabled:false}));
  }
  const db=database();
  const fast=params.has('fast'),requested=params.get('wallet');
  if(requested&&!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(requested)){res.statusCode=400;return res.end(JSON.stringify({ok:false}));}
  const {rows:[account]}=await db.query(`SELECT c.id,c.environment,c.broker_server,c.wallet_observed_at,c.device_id FROM treasury.treasury_mt5_connection c JOIN treasury.treasury_mt5_device d ON d.id=c.device_id AND d.author_subject=c.author_subject
    WHERE c.author_subject=$1 AND c.status='verified_readonly' AND d.revoked_at IS NULL AND d.paired_at IS NOT NULL AND ($2::uuid IS NULL OR c.id=$2) ORDER BY c.wallet_observed_at DESC NULLS LAST LIMIT 1`,[subject,requested||null]);
  if(requested&&!account){res.statusCode=404;return res.end(JSON.stringify({ok:false}));}
  const connectionId=account?.id||null;
  const [{rows:quotes},{rows:history}]=await Promise.all([
   db.query('SELECT symbol,bid,ask,tick_at,received_at,device_id FROM treasury.account_quote WHERE connection_id=$1',[connectionId]),
   db.query(`SELECT * FROM (SELECT date_trunc('minute',tick_at) AS bucket,max(tick_at) AS tick_at,
    (array_agg(bid ORDER BY tick_at DESC))[1] AS bid,(array_agg(ask ORDER BY tick_at DESC))[1] AS ask,
    (array_agg((bid+ask)/2 ORDER BY tick_at ASC))[1] AS open_mid,max((bid+ask)/2) AS high_mid,min((bid+ask)/2) AS low_mid,
    (array_agg((bid+ask)/2 ORDER BY tick_at DESC))[1] AS close_mid FROM treasury.account_quote_history WHERE connection_id=$1 AND tick_at>now()-interval '7 days'
    GROUP BY 1 ORDER BY 1 DESC LIMIT $2) AS recent ORDER BY bucket`,[connectionId,fast?2:500]),
  ]);
  const q=quotes[0];const feeds=q&&q.device_id===account?.device_id?[{source_id:connectionId,symbol:q.symbol,state:Date.now()-new Date(account.wallet_observed_at).getTime()<45000?'connected':'stale',last_heartbeat_at:account.wallet_observed_at,environment:account.environment,broker_server:account.broker_server}]:[];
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
    const {rows}=await db.query(`SELECT bid,ask,tick_at FROM treasury.account_quote_history WHERE connection_id=$1 AND tick_at>now()-interval '5 minutes' ORDER BY tick_at DESC LIMIT 3000`,[connectionId]);
    recentTicks=rows.reverse().map(x=>({t:new Date(x.tick_at).getTime(),bid:Number(x.bid),ask:Number(x.ask)}));
  }
  // External reference must never block the fresh broker path.
  if(!executable){reference=await getGoldReference();if(!fast){referenceHistory=await loadGoldReferenceHistory(db);if(reference?.fresh)await persistGoldReference(db,reference).catch(()=>{});}}
  const shownSource=executable?'broker':reference?.fresh?'reference':'none';
  if(reference?.fresh&&Number.isFinite(Date.parse(reference.updatedAt))&&!referenceHistory.some(p=>p.t===Date.parse(reference.updatedAt)))
    referenceHistory.push({t:Date.parse(reference.updatedAt),price:reference.price});
  return res.end(JSON.stringify({ok:true,connectionId,displaySource:shownSource,reference,
    referencePoints:referenceHistory,recentTicks,partial:fast,executionEnabled:false,quote:quote?{
   symbol:quote.symbol,bid:Number(quote.bid),ask:Number(quote.ask),tickAt:new Date(quote.tick_at).toISOString(),
   fresh:Boolean(freshness),ageMs:Math.max(0,Date.now()-new Date(quote.tick_at).getTime()),
  }:null,points,feed:feed?{sourceId:feed.source_id,symbol:feed.symbol,state:feed.state,
   environment:feed.environment,brokerServer:feed.broker_server,heartbeatFresh,quoteFresh:Boolean(freshness),wallet:heartbeatFresh&&feed.state==='connected'&&Date.now()-Date.parse(feed.wallet_at)<45000?feed.wallet:null}:null}));
 }catch(error){
  console.warn('Treasury market snapshot unavailable',error?.code||error?.name);
  if(!reference)reference=await getGoldReference();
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
