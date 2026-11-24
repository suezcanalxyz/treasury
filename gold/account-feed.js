import {isToken,digest,accountIdentity} from './device-pairing.js';
export function accountTickIdentity(input,tick){
 const identity=accountIdentity(input.account);
 if(tick.symbol!=='XAUUSD')throw new RangeError('Unsupported symbol');
 const raw=Date.parse(input.rawTickAt),offset=input.timestampOffset;
 if(!Number.isFinite(raw)||![0,7200].includes(offset)||
 (offset===7200&&identity.server!=='MetaQuotes-Demo')||raw-offset*1000!==tick.tickAt.getTime())throw new RangeError('Invalid clock correction');
 return identity;
}
export async function authorizeAccountFeed(db,credential,identity,admin=process.env.TREASURY_ADMIN_SUBJECT){
 if(!isToken(credential))return null;
 const {rows:[row]}=await db.query(`SELECT c.id AS connection_id,d.id AS device_id,d.author_subject,c.environment
 FROM treasury.treasury_mt5_device d JOIN treasury.treasury_mt5_connection c
 ON c.device_id=d.id AND c.author_subject=d.author_subject
 WHERE d.credential_digest=$1 AND d.revoked_at IS NULL AND d.paired_at IS NOT NULL
 AND (d.author_subject=$2 OR EXISTS(SELECT 1 FROM treasury.workspace_member m WHERE m.subject=d.author_subject AND m.enabled))
 AND c.account_login=$3 AND c.broker_server=$4 AND c.environment=$5
 AND c.status='verified_readonly' AND c.wallet_observed_at>now()-interval '45 seconds'
 AND c.wallet_snapshot->>'tradeMode'=CASE WHEN c.environment='demo' THEN '0' ELSE '2' END
 FOR SHARE OF d,c`,[digest(credential),admin||null,identity.login,identity.server,identity.environment]);
 return row||null;
}
export async function saveAccountTick(db,account,tick){
 const values=[account.connection_id,tick.symbol,tick.bid,tick.ask,tick.tickAt];
 const {rowCount}=await db.query(`INSERT INTO treasury.account_quote_history(connection_id,symbol,bid,ask,tick_at)
 VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,values);
 if(!rowCount)return false;
 const latest=await db.query(`INSERT INTO treasury.account_quote AS q(connection_id,symbol,bid,ask,tick_at,device_id)
 VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(connection_id) DO UPDATE SET symbol=excluded.symbol,bid=excluded.bid,ask=excluded.ask,
 tick_at=excluded.tick_at,device_id=excluded.device_id,received_at=now() WHERE excluded.tick_at>q.tick_at RETURNING connection_id`,[...values,account.device_id]);
 return Boolean(latest.rowCount);
}
export async function loadAccountFeed(db,subject,connectionId){
 const {rows:[row]}=await db.query(`SELECT q.symbol,q.bid,q.ask,q.tick_at,q.received_at,c.environment,
 (q.tick_at>now()-interval '45 seconds' AND c.wallet_observed_at>now()-interval '45 seconds' AND q.device_id=c.device_id) AS ready
 FROM treasury.account_quote q JOIN treasury.treasury_mt5_connection c ON c.id=q.connection_id
 JOIN treasury.treasury_mt5_device d ON d.id=c.device_id AND d.author_subject=c.author_subject
 WHERE c.id=$1 AND c.author_subject=$2 AND c.status='verified_readonly' AND d.revoked_at IS NULL AND d.paired_at IS NOT NULL`,[connectionId,subject]);
 return row||null;
}
