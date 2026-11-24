import {securityHeaders,workspaceSubjectForRequest} from '../../gold/auth.js';
import {database} from '../../gold/store.js';
import {readJsonBody} from '../../gold/feed-policy.js';
import {accountIdentity,isToken} from '../../gold/device-pairing.js';
import {authorizeAccountFeed} from '../../gold/account-feed.js';
import {warmRunningDemo} from '../../gold/lab/paper-basket.js';
import {validateBars,storeBars} from '../../gold/history-archive.js';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export default async function history(req,res){
 securityHeaders(res);res.setHeader('Content-Type','application/json');
 const reply=(n,v)=>{res.statusCode=n;return res.end(JSON.stringify(v));};
 try{
 if(req.method==='POST'){
  const credential=String(req.headers.authorization||'').replace(/^Bearer /,'');
  if(!isToken(credential))return reply(401,{ok:false});
  const input=await readJsonBody(req,65536),identity=accountIdentity(input.account),bars=validateBars(input);
  const db=await database().connect();
  try{await db.query('BEGIN');const account=await authorizeAccountFeed(db,credential,identity);
  if(!account){await db.query('ROLLBACK');return reply(403,{ok:false});}
  await storeBars(db,account.connection_id,input.resolution,bars);await db.query('COMMIT');
  let warmed=0;
  // History stays durable even if the running demo cannot be initialized.
  if(account.environment==='demo')try{
   await db.query('BEGIN');
   if(await authorizeAccountFeed(db,credential,identity))warmed=await warmRunningDemo(db,account.connection_id,account.author_subject);
   await db.query('COMMIT');
  }catch(e){await db.query('ROLLBACK').catch(()=>{});console.warn('Treasury history warmup deferred',e?.code||e?.name);}
  return reply(200,{ok:true,count:bars.length,warmed});
  }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
 }
 if(req.method!=='GET')return reply(405,{ok:false});
 const subject=await workspaceSubjectForRequest(req);if(!subject)return reply(401,{ok:false});
 const p=new URL(req.url,'https://treasury.suezcanal.xyz').searchParams, wallet=p.get('wallet'),days=Number(p.get('days')||93),resolution=p.get('resolution')||'H1';
 if(!uuid.test(wallet||'')||![1,7,30,93].includes(days)||!['M1','M15','H1'].includes(resolution)||(resolution==='M1'&&days!==1)||(resolution==='M15'&&days>7))return reply(400,{ok:false});
 const {rows}=await database().query(`SELECT a.bar_at,a.open_price,a.high_price,a.low_price,a.close_price FROM treasury.account_candle_archive a JOIN treasury.treasury_mt5_connection c ON c.id=a.connection_id WHERE c.id=$1 AND c.author_subject=$2 AND c.status='verified_readonly' AND a.resolution=$3 AND a.bar_at>=now()-($4::int*interval '1 day') ORDER BY a.bar_at LIMIT 2500`,[wallet,subject,resolution,days]);
 return reply(200,{ok:true,source:'mt5_bid_ohlc',resolution,points:rows.map(r=>({t:new Date(r.bar_at).getTime(),open:Number(r.open_price),high:Number(r.high_price),low:Number(r.low_price),close:Number(r.close_price)}))});
 }catch(e){return reply(e instanceof RangeError||e instanceof SyntaxError?400:503,{ok:false,error:'history_unavailable'});}
}
