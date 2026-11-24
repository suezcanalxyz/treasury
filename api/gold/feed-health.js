import { adminSubjectForRequest,workspaceSubjectForRequest,securityHeaders } from '../../gold/auth.js';
import { authorizedFeed,readJsonBody,validateFeedMetadata,validateWallet } from '../../gold/feed-policy.js';
import { database } from '../../gold/store.js';

export default async function feedHealth(req,res){
 securityHeaders(res);
 res.setHeader('Content-Type','application/json');
 if(req.method==='GET'){
  if(!await workspaceSubjectForRequest(req,res)||!adminSubjectForRequest(req)){res.statusCode=401;return res.end(JSON.stringify({ok:false}));}
  try{
   const {rows}=await database().query(`SELECT source_id,symbol,broker_server,right(account_login,4) AS account_suffix,environment,state,
    last_tick_at,last_heartbeat_at,CASE WHEN last_error IS NOT NULL THEN 'feed_error' END AS last_error,worker_version,accepted_ticks,rejected_ticks,
    (now()-last_heartbeat_at) < interval '45 seconds' AS heartbeat_fresh,
    last_tick_at IS NOT NULL AND (now()-last_tick_at)<interval '60 seconds' AS quote_fresh
    FROM treasury.treasury_feed_health ORDER BY last_heartbeat_at DESC LIMIT 10`);
   return res.end(JSON.stringify({ok:true,sources:rows}));
  }catch{res.statusCode=503;return res.end(JSON.stringify({ok:false,error:'feed_health_unavailable'}));}
 }
 if(req.method!=='POST'){res.setHeader('Allow','GET, POST');res.statusCode=405;return res.end(JSON.stringify({ok:false}));}
 if(!authorizedFeed(req)){res.statusCode=403;return res.end(JSON.stringify({ok:false}));}
 try{
  const payload=await readJsonBody(req,4096);
  const data=validateFeedMetadata(payload);
  const wallet=validateWallet(payload.wallet,data.environment);
  if(wallet&&(!data.accountLogin||!data.brokerServer||data.state!=='connected'))throw new RangeError('invalid_wallet_source');
  await database().query(`INSERT INTO treasury.treasury_feed_health AS target
  (source_id,symbol,broker_server,account_login,environment,worker_version,state,last_tick_at,last_heartbeat_at,last_error,last_error_at)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8,now(),$9,CASE WHEN $7='error' THEN now() ELSE NULL END)
  ON CONFLICT(source_id) DO UPDATE SET
    symbol=excluded.symbol,broker_server=excluded.broker_server,account_login=excluded.account_login,
    environment=excluded.environment,worker_version=excluded.worker_version,
    state=excluded.state,last_heartbeat_at=now(),updated_at=now(),
    last_tick_at=COALESCE(GREATEST(target.last_tick_at,excluded.last_tick_at),target.last_tick_at,excluded.last_tick_at),
    last_error=CASE WHEN excluded.state='error' THEN excluded.last_error ELSE NULL END,
    last_error_at=CASE WHEN excluded.state='error' THEN now() ELSE target.last_error_at END`,
   [data.sourceId,data.symbol,data.brokerServer,data.accountLogin,data.environment,data.workerVersion,
    data.state,data.lastTickAt,data.error||null]);
  if(wallet)await database().query(`UPDATE treasury.treasury_feed_health SET wallet_snapshot=$2::jsonb,wallet_observed_at=now() WHERE source_id=$1 AND account_login=$3 AND broker_server=$4 AND environment=$5`,[data.sourceId,JSON.stringify(wallet),data.accountLogin,data.brokerServer,data.environment]);
  return res.end(JSON.stringify({ok:true,status:'recorded'}));
 }catch(e){res.statusCode=e instanceof RangeError||e instanceof SyntaxError?400:503;return res.end(JSON.stringify({ok:false,reason:res.statusCode===400?'invalid_heartbeat':'storage_unavailable'}));}
}
