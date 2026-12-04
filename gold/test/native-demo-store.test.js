import test from 'node:test';
import assert from 'node:assert/strict';
import {baseDefinition} from '../lab/library-review.mjs';
import {startArena,getDemoPreparation,arenaConnections,presentArena} from '../lab/arena-store.mjs';
import {advanceNativeArena} from '../lab/native-arena-store.mjs';
import {latestSharedQuote,persistSharedQuote} from '../lab/shared-market-store.mjs';
import {runNativeMarketCycle} from '../lab/native-demo-worker.mjs';
const source='oanda_practice';
function flags(t){
 for(const [k,v] of Object.entries({TREASURY_NATIVE_DEMO_ENABLED:'1',TREASURY_MARKET_DATA_APPROVED:'1',TREASURY_ADMIN_SUBJECT:'fixture-admin'})){
  const old=process.env[k];process.env[k]=v;t.after(()=>{if(old===undefined)delete process.env[k];else process.env[k]=old;});
 }
}
function fixture(){
 const at=Date.now(),end=Math.floor(at/60000)*60000;
 const candles=Array.from({length:650},(_,i)=>{const x=end-(650-i)*60000,c=3400+i*.1;return {source,symbol:'XAUUSD',resolution:'M1',bar_at:new Date(x),closed_at:new Date(x+60000),open_price:c-.05,high_price:c+.3,low_price:c-.3,close_price:c}});
 const q={source,symbol:'XAUUSD',observed_at:new Date(at-10),bid:'3500',ask:'3500.15'};
 const calls=[],sessions=new Map();
 const db={query:async(sql,args=[])=>{
  calls.push({sql,args});
  if(sql.includes('strategy_library_revision r LEFT JOIN'))return {rows:[{strategy_id:'TR-01',revision:2,definition:{...baseDefinition('TR-01'),version:2},decision:'approve_demo',author_subject:'fixture-author'}]};
  if(sql.includes('FROM treasury.treasury_mt5_connection'))return {rows:[]};
  if(sql.includes('FROM treasury.treasury_demo'))return {rows:[]};
  if(sql.includes('FROM treasury.shared_market_candle'))return {rows:candles};
  if(sql.includes('FROM treasury.shared_market_quote'))return {rows:sql.includes('observed_at>$3')?[{...q,observed_at:new Date(args[2].getTime()+1000)}]:[q]};
  if(sql.startsWith('INSERT INTO treasury.gold_arena')){
   if(sessions.has(args[0]))return {rows:[]};
   const row={id:'run-'+args[0],author_subject:args[0],connection_id:null,state:JSON.parse(args[1]),started_at:args[2],stopped_at:null,updated_at:args[2]};
   sessions.set(args[0],row);return {rows:[row]};
  }
  if(sql.includes('FROM treasury.gold_arena')&&sql.includes('FOR UPDATE'))return {rows:sessions.has(args[0])?[sessions.get(args[0])]:[]};
  if(sql.startsWith('UPDATE treasury.gold_arena')){sessions.get(args[2]).state=JSON.parse(args[1]);return {rowCount:1,rows:[]};}
  return {rows:[]};
 }};
 return {db,calls,sessions,q};
}
test('native start uses the authenticated owner, no MT5 connection, and independent persisted states',async t=>{
 flags(t);const {db,calls,sessions}=fixture();
 const input={connectionId:'native',ids:['TR-01'],capital:100,variant:'baseline'};
 assert.equal((await getDemoPreparation(db,'owner-a',input)).ready,true);
 assert.equal((await arenaConnections(db,'owner-a'))[0].id,'native');
 const a=await startArena(db,'owner-a',input),b=await startArena(db,'owner-b',input);
 assert.equal(a.connectionId,'native');assert.equal(a.brokerConnected,false);assert.notEqual(a.id,b.id);
 assert.equal(sessions.get('owner-a').connection_id,null);
 assert.equal(presentArena(sessions.get('owner-a')).walletType,'native_virtual');
 await assert.rejects(()=>startArena(db,'owner-a',input),/Stop the existing demo/);
 const at=sessions.get('owner-a').state.lastTick+2000;
 assert.equal(await advanceNativeArena(db,'owner-a',at),true);
 assert.equal(sessions.get('owner-a').state.quotes,1);
 assert.equal(sessions.get('owner-b').state.quotes,0);
 assert.equal(await advanceNativeArena(db,'unknown-owner',at),false);
 const writes=calls.filter(c=>c.sql.startsWith('UPDATE treasury.gold_arena'));
 assert.equal(writes.length,1);assert.equal(writes[0].args[2],'owner-a');
 assert.match(writes[0].sql,/author_subject=\$3/);
});
test('native is disabled without approval and stale evidence cannot be written',async t=>{
 flags(t);process.env.TREASURY_MARKET_DATA_APPROVED='0';
 const {db,calls}=fixture();
 await assert.rejects(()=>startArena(db,'owner',{connectionId:'native',ids:['TR-01'],capital:100}),/not configured/);
 assert.equal(calls.length,0);
 const q=await latestSharedQuote(db,Date.now());
 await assert.rejects(()=>persistSharedQuote(db,{...q,at:Date.now()-120000}),/invalid_shared_quote/);
});
test('Postgres Date quote timestamps retain milliseconds',async()=>{
 const at=Date.UTC(2026,10,24,12,0,0,123);
 const db={query:async()=>({rows:[{source,symbol:'XAUUSD',observed_at:new Date(at),bid:'3500',ask:'3500.15'}]})};
 assert.equal((await latestSharedQuote(db,at)).at,at);
});
test('one provider quote is fetched once for all enabled subjects, with isolated transactions',async t=>{
 flags(t);
 const at=Date.now(),quote={source,symbol:'XAUUSD',paperOnly:true,at:at-1,bid:3500,ask:3500.15};
 let quoteCalls=0,ingestCalls=0;const scopes=[],transactions=[];
 const provider={quote:async()=>{quoteCalls++;return quote},candles:async()=>[]};
 const ingestDb={query:async()=>{ingestCalls++;return {rowCount:1}}};
 const appPool={query:async()=>({rows:[{subject:'a'},{subject:'b'}]}),connect:async()=>({query:async(sql,args)=>{transactions.push(sql);if(sql.includes('set_config'))scopes.push(args[0]);return {rows:[]}},release(){}})};
 const result=await runNativeMarketCycle({provider,ingestDb,appPool,checkpoint:{},now:()=>at});
 assert.equal(quoteCalls,1);assert.equal(ingestCalls,1);assert.deepEqual(scopes,['a','b']);
 assert.equal(result.accounts,2);assert.equal(result.failed,0);assert.equal(transactions.filter(s=>s==='COMMIT').length,2);
});
