import pg from 'pg';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {connectionOptions} from '../db-connection.js';
import {database} from '../store.js';
import {createPracticeMarketData} from './practice-market-data.mjs';
import {nativeDemoEnabled,advanceNativeArena} from './native-arena-store.mjs';
import {scopeArena} from './arena-store.mjs';
import {persistSharedCandles,persistSharedQuote} from './shared-market-store.mjs';

// One poll of market data, shared across every enabled account. No broker orders.
export async function runNativeMarketCycle({provider,ingestDb,appPool,checkpoint,now=Date.now,adminSubject=null}){
 if(!checkpoint||typeof checkpoint!=='object')throw new TypeError('checkpoint required');
 const started=now();
 let historyRows=0;
 if(!Number.isFinite(checkpoint.historyAt)||started-checkpoint.historyAt>=60000){
  const first=!Number.isFinite(checkpoint.historyAt);
  for(const [frame,initial] of [['M1',5000],['M15',3000],['H1',1000]]){
   const rows=await provider.candles('XAUUSD',frame,first?initial:3);
   historyRows+=await persistSharedCandles(ingestDb,rows,now());
  }
  checkpoint.historyAt=now();
 }
 const quote=await provider.quote('XAUUSD');
 const inserted=await persistSharedQuote(ingestDb,quote,now());
 const {rows}=await appPool.query('SELECT subject FROM treasury.workspace_member WHERE enabled=true ORDER BY subject');
 const subjects=[...new Set([...rows.map(r=>r.subject),adminSubject].filter(s=>typeof s==='string'&&s.length>0&&s.length<=200))];
 let advanced=0,failed=0;
 for(const subject of subjects){
  let db;
  try{
   db=await appPool.connect();await db.query('BEGIN');await scopeArena(db,subject);
   if(await advanceNativeArena(db,subject,now(),'oanda_practice'))advanced++;
   await db.query('COMMIT');
  }catch{failed++;if(db)await db.query('ROLLBACK').catch(()=>{});}
  finally{db?.release();}
 }
 return {quoteAt:quote.at,inserted,historyRows,accounts:subjects.length,advanced,failed};
}
async function main(){
 if(!nativeDemoEnabled())throw new Error('native_demo_not_enabled_or_approved');
 const provider=createPracticeMarketData({accountId:process.env.TREASURY_OANDA_PRACTICE_ACCOUNT,token:process.env.TREASURY_OANDA_PRACTICE_TOKEN,licensed:true});
 const ingestDb=new pg.Pool(connectionOptions(process.env.TREASURY_MARKET_INGEST_DATABASE_URL,process.env.TREASURY_DB_CA_PEM)),appPool=database(),checkpoint={};
 let stopping=false;
 const stop=()=>{stopping=true;};
 process.on('SIGINT',stop);process.on('SIGTERM',stop);
 const loop=process.argv.includes('--loop');
 try{
  do{
   try{console.log(JSON.stringify(await runNativeMarketCycle({provider,ingestDb,appPool,checkpoint,adminSubject:process.env.TREASURY_ADMIN_SUBJECT})));}catch{console.error('native_market_cycle_unavailable');if(!loop)process.exitCode=1;}
   if(loop&&!stopping)await delay(5000);
  }while(loop&&!stopping);
 }finally{await Promise.all([ingestDb.end(),appPool.end()]);}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main().catch(()=>{console.error('native_worker_configuration_error');process.exitCode=1;});
