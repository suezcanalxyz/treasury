import {brokerDeviceAction,listBrokerSessions} from '../../gold/broker-execution.js';
import {randomUUID} from 'node:crypto';
import {workspaceSubjectForRequest,securityHeaders} from '../../gold/auth.js';
import {database} from '../../gold/store.js';
import {readJsonBody,validateWallet} from '../../gold/feed-policy.js';
import {token,isToken,digest,accountIdentity} from '../../gold/device-pairing.js';
import {loadWallets} from '../../gold/wallet-view.js';
import {loadSession} from '../../gold/session-view.js';
const origin='https://treasury.suezcanal.xyz';
export default async function device(req,res){
 securityHeaders(res);res.setHeader('Content-Type','application/json');
 const respond=(status,value)=>{res.statusCode=status;return res.end(JSON.stringify(value));};
 if(req.method==='GET'){
  const subject=await workspaceSubjectForRequest(req);if(!subject)return respond(401,{ok:false});
  try{const db=database();const [accounts,session,brokerSessions]=await Promise.all([loadWallets(db,subject),loadSession(db,subject),process.env.TREASURY_BROKER_EXECUTION_ENABLED==='true'?listBrokerSessions(db,subject):[]]);return respond(200,{ok:true,accounts,session,brokerSessions});}catch{return respond(503,{ok:false,error:'wallet_unavailable'});}
 }
 if(req.method!=='POST')return respond(405,{ok:false});
 try{
  const input=await readJsonBody(req,4096);
  if(input.action==='create'||input.action==='revoke'){
   const subject=await workspaceSubjectForRequest(req);
   if(!subject||req.headers.origin!==origin)return respond(403,{ok:false,error:'session_required'});
   if(input.action==='revoke'){
    const {rowCount}=await database().query('UPDATE treasury.treasury_mt5_device SET revoked_at=now(),credential_digest=NULL,pairing_digest=NULL WHERE id=$1 AND author_subject=$2 AND revoked_at IS NULL',[input.id,subject]);
    return respond(rowCount?200:404,{ok:Boolean(rowCount)});
   }
   const code=token(),deviceId=randomUUID();
   await database().query('INSERT INTO treasury.treasury_mt5_device(id,author_subject,pairing_digest,pairing_expires_at) VALUES($1,$2,$3,now()+interval \'10 minutes\')',[deviceId,subject,digest(code)]);
   return respond(200,{ok:true,code,deviceId});
  }
  if(input.action==='redeem'){
   if(!isToken(input.code))return respond(400,{ok:false,error:'invalid_code'});
   const credential=token();
   const {rowCount}=await database().query('UPDATE treasury.treasury_mt5_device SET pairing_digest=NULL,credential_digest=$2,paired_at=now(),last_seen_at=now() WHERE pairing_digest=$1 AND pairing_expires_at>now() AND paired_at IS NULL AND revoked_at IS NULL AND (author_subject=$3 OR EXISTS(SELECT 1 FROM treasury.workspace_member m WHERE m.subject=author_subject AND m.enabled))',[digest(input.code),digest(credential),process.env.TREASURY_ADMIN_SUBJECT||null]);
   return rowCount?respond(200,{ok:true,credential}):respond(403,{ok:false,error:'code_expired_or_used'});
  }
  const credential=String(req.headers.authorization||'').replace(/^Bearer /,'');
  if(!isToken(credential))return respond(401,{ok:false,error:'pair_device'});
  if(['execution-poll','execution-arm','execution-ack'].includes(input.action)){const result=await brokerDeviceAction(database(),credential,input);return respond(200,{ok:true,...result});}
  if(input.action!=='wallet')return respond(400,{ok:false});
  const identity=accountIdentity(input.account),wallet=validateWallet(input.wallet,identity.environment);
  if(!wallet||wallet.tradeMode!==input.account.tradeMode)throw new RangeError('Invalid wallet');
  const {rowCount}=await database().query(`WITH device AS (UPDATE treasury.treasury_mt5_device SET last_seen_at=now() WHERE credential_digest=$1 AND revoked_at IS NULL AND (author_subject=$8 OR EXISTS(SELECT 1 FROM treasury.workspace_member m WHERE m.subject=author_subject AND m.enabled)) RETURNING id,author_subject),
  inactive AS (UPDATE treasury.treasury_mt5_connection c SET wallet_snapshot=NULL,wallet_observed_at=NULL FROM device d WHERE c.device_id=d.id AND c.author_subject=d.author_subject AND (c.account_login<>$4 OR c.broker_server<>$3) RETURNING c.id)
  INSERT INTO treasury.treasury_mt5_connection AS c(id,author_subject,broker_server,account_login,environment,status,challenge_nonce,challenge_expires_at,verified_at,device_id,wallet_snapshot,wallet_observed_at)
  SELECT $2,d.author_subject,$3,$4,$5,'verified_readonly',$6,now(),now(),d.id,$7::jsonb,now() FROM device d
  ON CONFLICT(author_subject,broker_server,account_login) DO UPDATE SET environment=excluded.environment,status='verified_readonly',device_id=excluded.device_id,wallet_snapshot=excluded.wallet_snapshot,wallet_observed_at=now(),verified_at=COALESCE(c.verified_at,now()) WHERE c.status<>'revoked' RETURNING id`,[digest(credential),randomUUID(),identity.server,identity.login,identity.environment,randomUUID(),JSON.stringify(wallet),process.env.TREASURY_ADMIN_SUBJECT||null]);
  return rowCount?respond(200,{ok:true}):respond(403,{ok:false,error:'device_revoked_or_account_blocked'});
 }catch(e){return respond(e instanceof RangeError||e instanceof SyntaxError?400:503,{ok:false,error:'device_request_failed'});}
}
