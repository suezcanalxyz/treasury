import {resolveSelection} from './library-review.mjs';
import {createNativeDemo,advanceNativeDemo,nativeDemoSummary,nativeQuoteReady,prepareNativeDemo} from './native-demo.mjs';
import {latestSharedQuote,sharedHistory,sharedQuotesAfter} from './shared-market-store.mjs';
import {vembitPaperProfile,modeledQuote,prepareVembitPaper,createVembitPaper,advanceVembitPaper,vembitPaperSummary} from './vembit-paper.mjs';
import {latestVembitMark,vembitHistory,vembitMarksAfter} from './vembit-market-store.mjs';
export const NATIVE_WALLET='native';
export const nativeDemoEnabled=()=>process.env.TREASURY_NATIVE_DEMO_ENABLED==='1'&&process.env.TREASURY_MARKET_DATA_APPROVED==='1';
function requireNative(){if(!nativeDemoEnabled())throw new RangeError('Treasury Paper is not configured');}
export function nativeProvider(){
 const source=process.env.TREASURY_NATIVE_MARKET_PROVIDER||'oanda_practice';
 if(!['oanda_practice','vembit'].includes(source))throw new RangeError('unsupported_native_provider');
 return source;
}
function currentVembitProfile(){return vembitPaperProfile(Number(process.env.TREASURY_VEMBIT_PAPER_SPREAD_USD));}
async function loadInputs(db,at){
 if(nativeProvider()==='vembit'){
  const profile=currentVembitProfile(),[mark,rows]=await Promise.all([latestVembitMark(db,'XAUUSD',at),vembitHistory(db,'XAUUSD',at)]);
  return {source:'vembit',mark,rows,profile};
 }
 const [quote,rows]=await Promise.all([latestSharedQuote(db,at),sharedHistory(db,at)]);
 return {source:'oanda_practice',quote,rows};
}
export function presentNativeArena(row){
 return row?{id:row.id,connectionId:NATIVE_WALLET,startedAt:row.started_at,stoppedAt:row.stopped_at,updatedAt:row.updated_at,...(row.state.marketSource==='vembit'?vembitPaperSummary(row.state):nativeDemoSummary(row.state))}:null;
}
export async function nativeWalletStatus(db,at=Date.now()){
 if(!nativeDemoEnabled())return null;
 const source=nativeProvider();
 const mark=source==='vembit'?await latestVembitMark(db,'XAUUSD',at):null;
 let q,ready;
 if(source==='vembit'){
  try{q=modeledQuote(mark,currentVembitProfile(),at);ready=Boolean(q);}catch{q=null;ready=false;}
 }else{q=await latestSharedQuote(db,at);ready=nativeQuoteReady(q,at);}
 return {id:NATIVE_WALLET,broker_server:'Treasury Paper',wallet_observed_at:ready?new Date(at).toISOString():null,tick_at:(q||mark)?new Date((q||mark).at).toISOString():null,wallet_ready:ready,environment:'demo',virtual:true,brokerConnected:false,marketSource:source,spreadModeled:source==='vembit'};
}
async function definitionsFor(db,input){
 const {ids,variant='baseline'}=input;
 if(!['baseline','paper_optimized'].includes(variant)||!Array.isArray(ids)||!ids.length)throw new RangeError('Select strategies');
 return resolveSelection(db,ids,variant,input.revisions,{activeOnly:true});
}
export async function getNativePreparation(db,subject,input){
 requireNative();
 const definitions=await definitionsFor(db,input),at=Date.now();
 const inputs=await loadInputs(db,at);
 return inputs.source==='vembit'?prepareVembitPaper({definitions,at,...inputs}):prepareNativeDemo({definitions,at,...inputs});
}
// Caller already authenticated subject and set the existing owner RLS scope.
export async function startNativeArena(db,subject,input){
 requireNative();
 const {capital,variant='baseline'}=input;
 if(!Number.isFinite(capital)||capital<100||capital>10000||Math.round(capital*100)/100!==capital)throw new RangeError('Select $100–10,000 virtual capital per strategy');
 const definitions=await definitionsFor(db,input);
 const {rows:classic}=await db.query('SELECT id FROM treasury.treasury_demo WHERE author_subject=$1 AND stopped_at IS NULL LIMIT 1',[subject]);
 if(classic.length)throw new RangeError('Stop the existing classic demo first');
 const at=Date.now(),inputs=await loadInputs(db,at);
 const state=inputs.source==='vembit'?createVembitPaper({definitions,capital,at,variant,...inputs}):createNativeDemo({definitions,capital,at,variant,...inputs});
 const {rows:[row]}=await db.query(`INSERT INTO treasury.gold_arena(author_subject,connection_id,state,started_at) VALUES($1,NULL,$2,$3)
 ON CONFLICT (author_subject) WHERE stopped_at IS NULL DO NOTHING RETURNING *`,[subject,JSON.stringify(state),new Date(at)]);
 if(!row)throw new RangeError('Stop the existing demo first');
 return presentNativeArena(row);
}
// Service worker calls this in an owner-scoped transaction; no browser polling needed.
export async function advanceNativeArena(db,subject,at=Date.now(),expectedSource=null){
 requireNative();
 const {rows:[row]}=await db.query(`SELECT * FROM treasury.gold_arena WHERE author_subject=$1 AND connection_id IS NULL
 AND state->>'walletType'='native_virtual' AND stopped_at IS NULL FOR UPDATE SKIP LOCKED`,[subject]);
 if(!row)return false;
 const state=row.state;
 if(expectedSource&&state.marketSource!==expectedSource)return false;
 const vembit=state.marketSource==='vembit';
 if(!vembit&&state.marketSource!=='oanda_practice')throw new RangeError('unknown_persisted_provider');
 const quotes=vembit?await vembitMarksAfter(db,'XAUUSD',state.lastTick,at):await sharedQuotesAfter(db,state.lastTick,at);
 if(!quotes.length)return false;
 let refreshAt=state.historyPolicy?.refreshedAt??0;
 for(const q of quotes){
  const refresh=q.at-refreshAt>=60000;
  const rows=refresh?(vembit?await vembitHistory(db,'XAUUSD',q.at):await sharedHistory(db,q.at)):undefined;
  if(vembit)advanceVembitPaper(state,q,q.at,rows);else advanceNativeDemo(state,q,q.at,rows);
  if(refresh)refreshAt=q.at;
 }
 await db.query('UPDATE treasury.gold_arena SET state=$2,updated_at=now() WHERE id=$1 AND author_subject=$3 AND connection_id IS NULL',[row.id,JSON.stringify(state),subject]);
 return true;
}
