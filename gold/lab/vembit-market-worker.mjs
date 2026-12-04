import pg from 'pg';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {createVembitMarketData} from './vembit-market-data.mjs';
import {persistVembitMarks,persistVembitCandles} from './vembit-market-store.mjs';
import {nativeDemoEnabled,advanceNativeArena} from './native-arena-store.mjs';
import {scopeArena} from './arena-store.mjs';
import {database} from '../store.js';
import {connectionOptions} from '../db-connection.js';

export const DEFAULT_MARKETS=Object.freeze(['XAUUSD','XAGUSD','EURUSD','GBPUSD','NAS100','SPX500','US30']);
// A single shared SSE connection; bounded sessions allow stalled streams to
// reconnect. No user identity, trading permission or broker orders involved.
export async function collectVembitWindow({provider,ingestDb,symbols=DEFAULT_MARKETS,signal,now=Date.now,windowMs=60000}){
 const deadline=AbortSignal.timeout(windowMs),combined=signal?AbortSignal.any([signal,deadline]):deadline;
 let batch=[],count=0,inserted=0,lastFlush=now(),latest=new Map();
 const flush=async()=>{
  if(!batch.length)return;
  const rows=batch;batch=[];inserted+=await persistVembitMarks(ingestDb,rows,now());lastFlush=now();
 };
 try{
  for await(const q of provider.stream(symbols,{signal:combined})){
   if(q.at<=(latest.get(q.symbol)??-Infinity))continue;
   latest.set(q.symbol,q.at);batch.push(q);count++;
   if(batch.length>=200||now()-lastFlush>=1000)await flush();
  }
 }catch(e){if(!combined.aborted)throw e;}
 finally{await flush();}
 return {count,inserted,latest:Object.fromEntries(latest)};
}
// Backfill independent native timeframes; no synthetic missing candles.
export async function refreshVembitHistory({provider,ingestDb,symbols=DEFAULT_MARKETS,checkpoint={},now=Date.now}){
 const frames={'1m':60000,'5m':300000,'15m':900000,'1h':3600000,'4h':14400000,'1d':86400000};
 let inserted=0,rejected=0,requests=0;
 for(const symbol of symbols)for(const [interval,width] of Object.entries(frames)){
  const key=symbol+':'+interval,bucket=Math.floor(now()/width)*width;
  if(checkpoint[key]===bucket)continue;
  const initial=checkpoint[key]===undefined;
  const {rows,rejected:bad}=await provider.history(symbol,interval,initial?500:5);requests++;
  inserted+=await persistVembitCandles(ingestDb,rows,now());rejected+=bad;
  // Extra page warms M5/H4 aggregations from M1/H1, instead of guessing gaps.
  if(initial&&['1m','1h'].includes(interval)&&rows.length){
   const older=await provider.history(symbol,interval,500,rows[0].t);requests++;
   inserted+=await persistVembitCandles(ingestDb,older.rows,now());rejected+=older.rejected;
  }
  checkpoint[key]=bucket;
 }
 return {inserted,rejected,requests};
}
export async function advanceVembitAccounts({appPool,now=Date.now,adminSubject=null}){
 const {rows}=await appPool.query('SELECT subject FROM treasury.workspace_member WHERE enabled=true ORDER BY subject');
 const subjects=[...new Set([...rows.map(r=>r.subject),adminSubject].filter(s=>typeof s==='string'&&s.length>0&&s.length<=200))];
 let advanced=0,failed=0;
 for(const subject of subjects){
  let db;
  try{
   db=await appPool.connect();await db.query('BEGIN');await scopeArena(db,subject);
   if(await advanceNativeArena(db,subject,now(),'vembit'))advanced++;
   await db.query('COMMIT');
  }catch{failed++;if(db)await db.query('ROLLBACK').catch(()=>{});}
  finally{db?.release();}
 }
 return {accounts:subjects.length,advanced,failed};
}
async function main(){
 if(!nativeDemoEnabled()||process.env.TREASURY_NATIVE_MARKET_PROVIDER!=='vembit')throw Error('vembit_not_enabled_or_approved');
 const token=process.env.TREASURY_VEMBIT_READ_TOKEN;
 if(!token)throw Error('vembit_read_token_required');
 const provider=createVembitMarketData({readToken:token});
 const ingestDb=new pg.Pool(connectionOptions(process.env.TREASURY_MARKET_INGEST_DATABASE_URL,process.env.TREASURY_DB_CA_PEM)),appPool=database();
 const stop=new AbortController();process.on('SIGINT',()=>stop.abort());process.on('SIGTERM',()=>stop.abort());
 const looping=process.argv.includes('--loop'),adminSubject=process.env.TREASURY_ADMIN_SUBJECT;
 const opts={provider,ingestDb,signal:stop.signal};
 const run=async(fn,interval)=>{do{try{console.log(JSON.stringify(await fn()));}catch{console.error('vembit_worker_cycle_failed');if(!looping)process.exitCode=1;}if(looping&&!stop.signal.aborted)await delay(interval,undefined,{signal:stop.signal}).catch(()=>{});}while(looping&&!stop.signal.aborted);};
 const historyCheckpoint={};
 try{
  await Promise.all([
   run(()=>collectVembitWindow({...opts,windowMs:looping?60000:5000}),1000),
   run(()=>refreshVembitHistory({...opts,checkpoint:historyCheckpoint}),15000),
   run(()=>advanceVembitAccounts({appPool,adminSubject}),5000)
  ]);
 }finally{await Promise.all([ingestDb.end(),appPool.end()]);}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main().catch(()=>{console.error('vembit_worker_configuration_error');process.exitCode=1;});
