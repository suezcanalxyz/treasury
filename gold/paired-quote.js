import {isToken,digest,accountIdentity} from './device-pairing.js';

export function pairedCredential(req) {
 const value=String(req.headers.authorization||'').replace(/^Bearer /,'');
 return isToken(value)?value:null;
}
export function validatePairedTick(input,validated) {
 const identity=accountIdentity(input.account);
 if(identity.environment!=='demo'||validated.symbol!=='XAUUSD')throw new RangeError('Only XAUUSD demo telemetry is accepted');
 const raw=Date.parse(input.rawTickAt),offset=input.timestampOffset;
 if(!Number.isFinite(raw)||![0,7200].includes(offset)||
   (offset===7200&&identity.server!=='MetaQuotes-Demo')||
   raw-offset*1000!==validated.tickAt.getTime())throw new RangeError('Invalid broker clock correction');
 return identity;
}
// Only the existing Treasury administrator's paired demo device may publish to
// the legacy shared quote stream. This is not a team-wide quote permission.
export async function authorizePairedQuote(db,credential,identity,admin=process.env.TREASURY_ADMIN_SUBJECT){
 if(!admin||!isToken(credential))return null;
 const {rows:[row]}=await db.query(`SELECT d.id,d.author_subject,c.account_login,c.broker_server
 FROM treasury.treasury_mt5_device d JOIN treasury.treasury_mt5_connection c
 ON c.device_id=d.id AND c.author_subject=d.author_subject
 WHERE d.credential_digest=$1 AND d.author_subject=$2 AND d.revoked_at IS NULL
 AND d.paired_at IS NOT NULL AND c.status='verified_readonly' AND c.environment='demo'
 AND c.account_login=$3 AND c.broker_server=$4
 AND c.wallet_observed_at>now()-interval '45 seconds'
 AND c.wallet_snapshot->>'tradeMode'='0' FOR SHARE OF d,c`,[digest(credential),admin,identity.login,identity.server]);
 return row||null;
}
export async function markPairedFeed(db,device,quote){
 await db.query(`INSERT INTO treasury.treasury_feed_health AS f
 (source_id,symbol,broker_server,account_login,environment,worker_version,state,last_tick_at,last_heartbeat_at)
 VALUES($1,'XAUUSD',$2,$3,'demo','treasury-connect/3.0','connected',$4,now())
 ON CONFLICT(source_id) DO UPDATE SET symbol=excluded.symbol,broker_server=excluded.broker_server,
 account_login=excluded.account_login,environment=excluded.environment,worker_version=excluded.worker_version,
 state='connected',last_tick_at=excluded.last_tick_at,last_heartbeat_at=now(),updated_at=now()
 WHERE f.last_tick_at IS NULL OR excluded.last_tick_at>=f.last_tick_at`,
 ['device-'+device.id,device.broker_server,device.account_login,quote.tickAt]);
}
