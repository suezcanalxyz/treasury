import test from 'node:test';
import assert from 'node:assert/strict';
import {baseDefinition} from '../lab/library-review.mjs';
import {vembitPaperProfile,modeledQuote,modeledHistory,createVembitPaper,advanceVembitPaper,vembitPaperSummary,prepareVembitPaper} from '../lab/vembit-paper.mjs';
import {persistVembitMarks,latestVembitMark} from '../lab/vembit-market-store.mjs';
import {collectVembitWindow,refreshVembitHistory} from '../lab/vembit-market-worker.mjs';
const at=Date.UTC(2026,10,24,12),profile=vembitPaperProfile(.3);
const mark=(t=at,symbol='XAUUSD')=>({source:'vembit',symbol,at:t,mark:3500,priceBasis:'provider_mark',bidAskVerified:false});
const rows=Array.from({length:650},(_,i)=>{const t=at-(650-i)*60000,c=3400+i*.1;return {source:'vembit',symbol:'XAUUSD',interval:'1m',t,closedAt:t+60000,o:c-.05,h:c+.3,l:c-.3,c,volume:0,priceBasis:'provider_mark'};});
test('explicit spread model, no real bid ask claims and matching candle price basis',()=>{
 for(const bad of [0,-1,NaN,undefined,21])assert.throws(()=>vembitPaperProfile(bad));
 const q=modeledQuote(mark(),profile,at);assert.equal(q.spreadModeled,true);assert.ok(Math.abs(q.ask-q.bid-.3)<1e-9);
 assert.equal(modeledQuote(mark(at-20000),profile,at),null);assert.equal(modeledQuote(mark(at+1),profile,at),null);
 assert.equal(modeledQuote({...mark(),bidAskVerified:true},profile,at),null);
 const h=modeledHistory([...rows,{...rows[0],source:'oanda_practice'}],profile,at);
 assert.equal(h.rows.length,650);assert.ok(Math.abs(h.rows[0].close_price-(rows[0].c-.15))<1e-9);
});
test('same paper engine, immutable per-run spread and isolated state',()=>{
 const input={definitions:[baseDefinition('TR-01')],capital:100,at,mark:mark(),rows,profile};
 assert.equal(prepareVembitPaper(input).ready,true);
 const a=createVembitPaper(input),b=createVembitPaper({...input,profile:vembitPaperProfile(.6)});
 assert.equal(a.barBasis,'modeled_bid_from_mark');assert.equal(a.costProfile.spreadUsd,.3);assert.equal(b.costProfile.spreadUsd,.6);
 advanceVembitPaper(a,mark(at+1000),at+1000);
 assert.equal(a.quotes,1);assert.equal(b.quotes,0);
 advanceVembitPaper(a,{...mark(at+2000),source:'oanda_practice'},at+2000);assert.equal(a.quotes,1);
 assert.equal(vembitPaperSummary(a).executionEnabled,false);assert.equal(vembitPaperSummary(a).brokerConnected,false);
 assert.throws(()=>createVembitPaper({...input,rows:[]}),/not_ready/);
});
test('shared stream archive deduplicates per symbol and uses raw marks, never bid ask',async()=>{
 const writes=[];
 const provider={stream:async function*(){yield mark(at-1000);yield mark(at-1000);yield mark(at-1000,'XAGUSD');yield mark(at);}};
 const db={query:async(sql,args)=>{writes.push({sql,args});return {rowCount:JSON.parse(args[0]).length};}};
 const result=await collectVembitWindow({provider,ingestDb:db,now:()=>at});
 assert.equal(result.count,3);assert.equal(result.inserted,3);assert.equal(writes.length,1);
 assert.ok(writes[0].sql.includes('treasury.vembit_mark'));assert.ok(!writes[0].sql.includes('bid,ask'));
 await assert.rejects(()=>persistVembitMarks(db,[{...mark(),source:'other'}],at));
 const q=await latestVembitMark({query:async()=>({rows:[{symbol:'XAUUSD',observed_at:new Date(at-123),mark:'3500'}]})},'XAUUSD',at);
 assert.equal(q.at,at-123);assert.equal(q.bidAskVerified,false);
});
test('historical requests are made only when their timeframe bucket advances',async()=>{
 const calls=[],checkpoint={};let clock=at;
 const provider={history:async(s,tf)=>{calls.push(tf);return {rows:[],rejected:0};}};
 const db={query:async()=>{throw Error('empty data must not be inserted');}};
 const opts={provider,ingestDb:db,symbols:['XAUUSD'],checkpoint,now:()=>clock};
 assert.equal((await refreshVembitHistory(opts)).requests,6);
 assert.equal((await refreshVembitHistory(opts)).requests,0);
 clock+=60000;assert.equal((await refreshVembitHistory(opts)).requests,1);assert.equal(calls.at(-1),'1m');
});

test('native start routes Vembit and keeps source and spread pinned through advancement',async t=>{
 const {startArena,getDemoPreparation,arenaConnections}=await import('../lab/arena-store.mjs');
 const {advanceNativeArena}=await import('../lab/native-arena-store.mjs');
 const vars={TREASURY_NATIVE_DEMO_ENABLED:'1',TREASURY_MARKET_DATA_APPROVED:'1',TREASURY_NATIVE_MARKET_PROVIDER:'vembit',TREASURY_VEMBIT_PAPER_SPREAD_USD:'.3',TREASURY_ADMIN_SUBJECT:'fixture-admin'};
 for(const [k,v] of Object.entries(vars)){const old=process.env[k];process.env[k]=v;t.after(()=>{if(old===undefined)delete process.env[k];else process.env[k]=old;});}
 const now=Date.now(),end=Math.floor(now/60000)*60000;
 const candles=rows.map((b,i)=>({...b,resolution:'1m',bar_at:new Date(end-(rows.length-i)*60000),closed_at:new Date(end-(rows.length-i-1)*60000)}));
 const stored=new Map(),calls=[];
 const db={query:async(sql,args=[])=>{
  calls.push({sql,args});
  if(sql.includes('strategy_library_revision r LEFT JOIN'))return {rows:[{strategy_id:'TR-01',revision:2,definition:{...baseDefinition('TR-01'),version:2},decision:'approve_demo',author_subject:'fixture-author'}]};
  if(sql.includes('FROM treasury.treasury_mt5_connection')||sql.includes('FROM treasury.treasury_demo'))return {rows:[]};
  if(sql.includes('FROM treasury.vembit_candle'))return {rows:candles};
  if(sql.includes('FROM treasury.vembit_mark'))return {rows:[{symbol:'XAUUSD',observed_at:sql.includes('observed_at>$2')?new Date(args[1].getTime()+1000):new Date(now-1),mark:'3500'}]};
  if(sql.startsWith('INSERT INTO treasury.gold_arena')){
   const row={id:'run-'+args[0],author_subject:args[0],connection_id:null,state:JSON.parse(args[1]),started_at:args[2],updated_at:args[2]};
   stored.set(args[0],row);return {rows:[row]};
  }
  if(sql.includes('FROM treasury.gold_arena')&&sql.includes('FOR UPDATE'))return {rows:stored.has(args[0])?[stored.get(args[0])]:[]};
  if(sql.startsWith('UPDATE treasury.gold_arena')){stored.get(args[2]).state=JSON.parse(args[1]);return {rowCount:1,rows:[]};}
  throw Error('unexpected query '+sql);
 }};
 const input={connectionId:'native',ids:['TR-01'],capital:100,variant:'baseline'};
 assert.equal((await getDemoPreparation(db,'owner',input)).ready,true);
 assert.equal((await arenaConnections(db,'owner'))[0].marketSource,'vembit');
 const a=await startArena(db,'owner',input);assert.equal(a.marketSource,'vembit');assert.equal(a.costProfile.spreadUsd,.3);
 assert.equal(stored.get('owner').connection_id,null);
 process.env.TREASURY_NATIVE_MARKET_PROVIDER='oanda_practice';
 process.env.TREASURY_VEMBIT_PAPER_SPREAD_USD='.6';
 const tick=stored.get('owner').state.lastTick+2000;
 assert.equal(await advanceNativeArena(db,'owner',tick,'oanda_practice'),false);
 assert.equal(await advanceNativeArena(db,'owner',tick,'vembit'),true);
 assert.equal(stored.get('owner').state.quotes,1);
 assert.equal(stored.get('owner').state.costProfile.spreadUsd,.3);
 assert.ok(!calls.some(c=>c.sql.includes('treasury.shared_market_quote')));
});
