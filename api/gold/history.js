import {loadGoldReferenceArchive} from '../../gold/reference-gold.js';
import {securityHeaders,workspaceSubjectForRequest} from '../../gold/auth.js';
import {database} from '../../gold/store.js';
import {nativeDemoEnabled,nativeProvider} from '../../gold/lab/native-arena-store.mjs';
import {vembitChartCandles} from '../../gold/lab/vembit-market-store.mjs';
import {readJsonBody} from '../../gold/feed-policy.js';
import {accountIdentity,isToken} from '../../gold/device-pairing.js';
import {loadCalibratedHistory} from '../../gold/lab/history-continuity.mjs';
import {authorizeAccountFeed} from '../../gold/account-feed.js';
import {warmRunningDemo} from '../../gold/lab/paper-basket.js';
import {storeSilverBars} from '../../gold/lab/external-evidence.mjs';
import {validateBars,storeBars} from '../../gold/history-archive.js';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export default async function history(req,res){
 securityHeaders(res);res.setHeader('Content-Type','application/json');
 const reply=(n,v)=>{res.statusCode=n;return res.end(JSON.stringify(v));};
 try{
 if(req.method==='POST'){
  const credential=String(req.headers.authorization||'').replace(/^Bearer /,'');
  if(!isToken(credential))return reply(401,{ok:false});
  const input=await readJsonBody(req,65536),identity=accountIdentity(input.account);
  const db=await database().connect();
  try{await db.query('BEGIN');const account=await authorizeAccountFeed(db,credential,identity);
  if(!account){await db.query('ROLLBACK');return reply(403,{ok:false});}
  let offset=0;
  if(input.clockProof){
   const proof=input.clockProof,stamp=Date.parse(proof.tickAt),raw=Date.parse(proof.rawTickAt);
   if(identity.server!=='MetaQuotes-Demo'||proof.timestampOffset!==7200||!Number.isFinite(stamp)||!Number.isFinite(raw)||raw-stamp!==7200000||stamp>Date.now()+5000||Date.now()-stamp>45000)throw new RangeError('Invalid history clock proof');
   const {rows}=await db.query("SELECT 1 FROM treasury.account_quote_history WHERE connection_id=$1 AND symbol='XAUUSD' AND tick_at=$2 AND bid=$3 AND ask=$4 LIMIT 1",[account.connection_id,new Date(stamp),proof.bid,proof.ask]);
   if(!rows.length)throw new RangeError('History clock proof not observed');
   offset=7200;
  }
  const bars=validateBars(input,Date.now(),offset);
  if(input.symbol!==undefined&&input.symbol!=='XAUUSD'){
   if(input.symbol!=='XAGUSD'||input.resolution!=='M15'||account.environment!=='demo')throw new RangeError('Unsupported auxiliary instrument');
   const stats=await storeSilverBars(db,account.connection_id,bars);await db.query('COMMIT');return reply(200,{ok:true,count:bars.length,source:'XAGUSD_M15',...stats});
  }
  const stats=await storeBars(db,account.connection_id,input.resolution,bars);await db.query('COMMIT');
  let warmed=0;
  // History stays durable even if the running demo cannot be initialized.
  if(account.environment==='demo')try{
   await db.query('BEGIN');
   if(await authorizeAccountFeed(db,credential,identity))warmed=await warmRunningDemo(db,account.connection_id,account.author_subject);
   await db.query('COMMIT');
  }catch(e){await db.query('ROLLBACK').catch(()=>{});console.warn('Treasury history warmup deferred',e?.code||e?.name);}
  return reply(200,{ok:true,count:bars.length,warmed,...stats});
  }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
 }
 if(req.method!=='GET')return reply(405,{ok:false});
 const subject=await workspaceSubjectForRequest(req);if(!subject)return reply(401,{ok:false});
 const p=new URL(req.url,'https://treasury.suezcanal.xyz').searchParams, wallet=p.get('wallet'),days=Number(p.get('days')||93),resolution=p.get('resolution')||'H1';
 if((wallet&&wallet!=='native'&&!uuid.test(wallet))||![1,7,30,93].includes(days)||!['M1','M15','H1'].includes(resolution)||(resolution==='M1'&&days!==1)||(resolution==='M15'&&days>7))return reply(400,{ok:false});
 const db=database();
 if(wallet==='native'){
  if(!nativeDemoEnabled()||nativeProvider()!=='vembit')return reply(404,{ok:false,error:'native_market_unavailable'});
  const interval={M1:'1m',M15:'15m',H1:'1h'}[resolution];
  return reply(200,{ok:true,source:'vembit_mark_ohlc',resolution,points:await vembitChartCandles(db,'XAUUSD',interval,Date.now(),{days,limit:2500})});
 }
 const referenceArchive=async()=>reply(200,{ok:true,source:'gold_reference_archive',resolution,points:await loadGoldReferenceArchive(db,days,resolution)});
 if(!wallet)return await referenceArchive();
 const {rows:[account]}=await db.query("SELECT c.id,c.broker_server FROM treasury.treasury_mt5_connection c WHERE c.id=$1 AND c.author_subject=$2 AND c.status='verified_readonly'",[wallet,subject]);
 if(!account)return reply(404,{ok:false});
 if(resolution==='H1'&&days>=30){
  // The longer display archive retains broker timestamps across DST regimes.
  const {rows}=await db.query(`SELECT a.bar_at,a.open_price,a.high_price,a.low_price,a.close_price
   FROM treasury.account_candle_archive a WHERE a.connection_id=$1 AND a.resolution='H1'
   AND a.bar_at>=now()-make_interval(days=>$2) AND a.bar_at+interval '1 hour'<=now()
   AND NOT EXISTS(SELECT 1 FROM treasury.account_candle_conflict f WHERE f.connection_id=a.connection_id
      AND f.symbol='XAUUSD' AND f.resolution=a.resolution AND f.bar_at=a.bar_at)
   ORDER BY a.bar_at LIMIT 2500`,[account.id,days]);
  if(rows.length)return reply(200,{ok:true,source:'mt5_bid_ohlc_broker_time',resolution,
   points:rows.map(r=>({t:Date.parse(r.bar_at),open:Number(r.open_price),high:Number(r.high_price),low:Number(r.low_price),close:Number(r.close_price)}))});
  return await referenceArchive();
 }
 const now=Date.now(),history=await loadCalibratedHistory(db,account.id,now,account.broker_server),step=resolution==='M1'?60000:resolution==='M15'?900000:3600000;
 const points=history.rows.filter(r=>r.resolution===resolution&&Date.parse(r.bar_at)>=now-days*86400000&&Date.parse(r.bar_at)+step<=now).sort((a,b)=>Date.parse(a.bar_at)-Date.parse(b.bar_at)).slice(-2500).map(r=>({t:Date.parse(r.bar_at),open:Number(r.open_price),high:Number(r.high_price),low:Number(r.low_price),close:Number(r.close_price)}));
 if(!points.length)return await referenceArchive();
 return reply(200,{ok:true,source:'mt5_bid_ohlc_calibrated',resolution,clock:history.clock,points});
 }catch(e){return reply(e instanceof RangeError||e instanceof SyntaxError?400:503,{ok:false,error:'history_unavailable'});}
}
