import { createHmac,timingSafeEqual } from 'node:crypto';
import { database } from '../../gold/store.js';
import { securityHeaders } from '../../gold/auth.js';

// Read-only bridge account proof. A local MT5 bridge must be provisioned separately.
// This endpoint never receives passwords and has no trade-order capability.
export function bridgeSignature(secret,payload) {
 const canonical=[payload.connection_id,payload.nonce,payload.login,payload.server,payload.timestamp,'READONLY'].join(':');
 return createHmac('sha256',secret).update(canonical).digest('hex');
}
export default async function bridge(req,res){
 securityHeaders(res);
 res.setHeader('Content-Type','application/json');
 if(req.method!=='POST'){res.statusCode=405;return res.end(JSON.stringify({ok:false}));}
 const secret=process.env.TREASURY_MT5_BRIDGE_SECRET;
 if(!secret||secret.length<32){res.statusCode=503;return res.end(JSON.stringify({ok:false,reason:'bridge_not_configured'}));}
 try{
  let payload=req.body;
  if(payload===undefined){
    const chunks=[];let bytes=0;
    for await(const chunk of req){bytes+=chunk.length;if(bytes>4096)throw new RangeError('Oversize');chunks.push(chunk);}
    payload=Buffer.concat(chunks).toString('utf8');
  }
  if(typeof payload==='string'){
    if(Buffer.byteLength(payload)>4096)throw new RangeError('Oversize');
    payload=JSON.parse(payload);
  }
  if(!payload||typeof payload!=='object'||Array.isArray(payload))throw new RangeError('Invalid proof');
  if(!/^[0-9a-f-]{36}$/i.test(payload.connection_id||'') ||
     !/^[0-9a-f-]{36}$/i.test(payload.nonce||'') ||
     !/^[0-9]{4,20}$/.test(payload.login||'') ||
     !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{2,127}$/.test(payload.server||'') ||
     !Number.isSafeInteger(payload.timestamp) || Math.abs(Date.now()-payload.timestamp)>60000 ||
     payload.access!=='read_only')throw new RangeError('Invalid account proof');
  const received=Buffer.from(String(req.headers['x-treasury-bridge-signature']||''),'hex');
  const expected=Buffer.from(bridgeSignature(secret,payload),'hex');
  if(received.length!==expected.length||!timingSafeEqual(received,expected))throw new RangeError('Invalid signature');
  const {rowCount}=await database().query(`
    UPDATE treasury.treasury_mt5_connection
    SET status='verified_readonly',verified_at=now(),challenge_expires_at=now()
    WHERE id=$1 AND challenge_nonce=$2 AND account_login=$3 AND broker_server=$4
      AND challenge_expires_at>now() AND status='awaiting_bridge'
  `,[payload.connection_id,payload.nonce,payload.login,payload.server]);
  if(!rowCount){res.statusCode=409;return res.end(JSON.stringify({ok:false,reason:'challenge_expired_or_used'}));}
  return res.end(JSON.stringify({ok:true,status:'verified_readonly'}));
 }catch(error){
  res.statusCode=error instanceof RangeError||error instanceof SyntaxError?400:503;
  return res.end(JSON.stringify({ok:false}));
 }
}
