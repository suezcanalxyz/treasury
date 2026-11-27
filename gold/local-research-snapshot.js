import {scopedAccount} from './account-dashboard.js';
import {presentArena} from './lab/arena-store.mjs';
import {listLibrary} from './lab/library-review.mjs';
import {loadCalibratedHistory} from './lab/history-continuity.mjs';
const numeric=v=>v!=null&&Number.isFinite(Number(v))?Number(v):null;
const bounded=(v,n)=>typeof v==='string'?v.slice(0,n):null;
// Explicit allowlist: no broker login, balances, pairing, user identifiers, attachment content or secrets.
export function projectIdea(r){
 const p=r.payload??{};return {title:bounded(p.title,120),note:bounded(p.note,1800),strategy:bounded(p.strategyId,24),revision:numeric(p.revision),createdAt:r.created_at,context:Object.fromEntries(['timeframe','entry','exit','direction','avoid','risk','counterexample'].map(k=>[k,bounded(p.context?.[k],500)])),parameters:(Array.isArray(p.parameters)?p.parameters:[]).slice(0,20).map(x=>({name:bounded(x.name,100),value:bounded(x.value,120),note:bounded(x.note,250)}))};
}
export function projectArena(a){
 if(!a)return null;return {startedAt:a.startedAt,lastTick:a.lastTick,allocated:numeric(a.allocated),equity:numeric(a.equity),realized:numeric(a.realized),trades:numeric(a.trades),open:numeric(a.open),strategies:(a.rows??[]).map(r=>({id:r.id,revision:r.version,reason:bounded(r.reason,200),trades:numeric(r.trades),realized:numeric(r.realized),profitFactor:numeric(r.profitFactor),winRate:numeric(r.winRate)}))};
}
export async function researchSnapshot(pool,subject){
 return scopedAccount(pool,subject,async db=>{
  const {rows:[row]}=await db.query('SELECT * FROM treasury.gold_arena WHERE author_subject=$1 AND stopped_at IS NULL ORDER BY started_at DESC LIMIT 1',[subject]);
  const {rows:[quote]}=await db.query(`SELECT q.symbol,q.bid,q.ask,q.tick_at,q.received_at,c.id AS connection_id,c.broker_server FROM treasury.account_quote q JOIN treasury.treasury_mt5_connection c ON c.id=q.connection_id JOIN treasury.treasury_mt5_device d ON d.id=c.device_id AND d.author_subject=c.author_subject WHERE c.author_subject=$1 AND c.environment='demo' AND c.status='verified_readonly' AND d.revoked_at IS NULL AND d.paired_at IS NOT NULL AND q.device_id=d.id AND ($2::uuid IS NULL OR c.id=$2) ORDER BY q.received_at DESC LIMIT 1`,[subject,row?.connection_id??null]);
  const {rows:ideas}=await db.query("SELECT created_at,payload #- '{screenshot,base64}' - 'files' AS payload FROM treasury.strategy_observation WHERE archived_at IS NULL AND author_subject=$1 AND payload->>'kind' IN ('strategy_research','human_observation','chart_annotation') ORDER BY created_at DESC LIMIT 8",[subject]);
  const {rows:drafts}=await db.query("SELECT r.created_at,r.payload FROM treasury.strategy_draft d JOIN treasury.strategy_draft_revision r ON r.draft_id=d.id AND r.revision=d.current_revision WHERE d.archived_at IS NULL AND d.created_by=$1 ORDER BY d.updated_at DESC LIMIT 5",[subject]);
  const now=Date.now(),tick=quote?Date.parse(quote.tick_at):NaN;
  const library=await listLibrary(db);
  const catalogue=library.filter(x=>!x.archived).map(x=>({id:x.id,title:bounded(x.definition?.title,100),family:x.family,revision:x.activeRevision,head:x.head,status:x.headStatus,tf:x.tf,signal:bounded(x.definition?.signal,80),risk:x.definition?.risk??null,params:x.definition?.params??null}));
  let history=null;if(quote){const h=await loadCalibratedHistory(db,quote.connection_id,now,quote.broker_server,true);history={clock:h.clock,coverage:Object.fromEntries(['M1','M15','H1'].map(res=>{const rows=h.rows.filter(r=>r.resolution===res).sort((a,b)=>Date.parse(a.bar_at)-Date.parse(b.bar_at));return [res,{count:rows.length,first:rows[0]?.bar_at??null,last:rows.at(-1)?.bar_at??null,recent:rows.slice(-24).map(r=>[Date.parse(r.bar_at),numeric(r.open_price),numeric(r.high_price),numeric(r.low_price),numeric(r.close_price)])}];})),silverCount:h.silver?.length??0,conflicts:h.conflicts?.length??0};}
  const trades=(row?.state?.legs??[]).flatMap(l=>(l.recent??[]).slice(0,6).map(t=>({strategy:l.id,side:t.side,openedAt:t.openedAt,closedAt:t.closedAt,pnl:numeric(t.pnl),reason:bounded(t.reason,100),mfe:numeric(t.mfe),mae:numeric(t.mae)}))).sort((a,b)=>Number(b.closedAt)-Number(a.closedAt)).slice(0,60);
  return {schema:'treasury-research-snapshot-v1',asOf:new Date(now).toISOString(),mode:'read_only_manual_export',market:quote?{symbol:quote.symbol,bid:numeric(quote.bid),ask:numeric(quote.ask),tickAt:quote.tick_at,receivedAt:quote.received_at,fresh:Number.isFinite(tick)&&tick<=now+5000&&now-tick<=45000}:null,session:projectArena(row?presentArena(row):null),catalogue,history,recentTrades:trades,ideas:ideas.map(projectIdea),drafts:drafts.map(r=>({createdAt:r.created_at,title:bounded(r.payload?.title,120),idea:bounded(r.payload?.idea,1500),entry:bounded(r.payload?.entry,700),exit:bounded(r.payload?.exit,700)})),limitations:['Own account financial data and personal notes only; shared catalogue definitions; no other member notes or attachments','Snapshot, not a streaming feed; no market forecast or execution permission','Free text may contain personal information: review before sharing with any model']};
 });
}

export async function exportVerifiedHistory(pool,subject){
 return scopedAccount(pool,subject,async db=>{
  const {rows:[account]}=await db.query("SELECT c.id,c.broker_server FROM treasury.treasury_mt5_connection c JOIN treasury.treasury_mt5_device d ON d.id=c.device_id AND d.author_subject=c.author_subject WHERE c.author_subject=$1 AND c.environment='demo' AND c.status='verified_readonly' AND d.revoked_at IS NULL AND d.paired_at IS NOT NULL ORDER BY (c.id=(SELECT connection_id FROM treasury.gold_arena WHERE author_subject=$1 AND stopped_at IS NULL LIMIT 1)) DESC NULLS LAST,c.wallet_observed_at DESC NULLS LAST LIMIT 1",[subject]);
  const now=Date.now();if(!account)return {schema:'treasury-verified-history-v1',asOf:new Date(now).toISOString(),clock:null,series:{},status:'no_demo_wallet'};
  const h=await loadCalibratedHistory(db,account.id,now,account.broker_server,true);
  const series=Object.fromEntries(['M1','M15','H1'].map(res=>[res,h.rows.filter(r=>r.resolution===res).sort((a,b)=>Date.parse(a.bar_at)-Date.parse(b.bar_at)).map(r=>[Date.parse(r.bar_at),numeric(r.open_price),numeric(r.high_price),numeric(r.low_price),numeric(r.close_price)])]));
  return {schema:'treasury-verified-history-v1',asOf:new Date(now).toISOString(),clock:h.clock,status:h.clock?'calibrated':'clock_unverified',series,silver:h.silver??[],conflicts:h.conflicts?.length??0,limitations:['Current verified clock regime only','No tick execution, synthetic fill or external replay data','Unresolved native conflicts excluded; coverage gaps may remain']};
 });
}
