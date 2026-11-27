import {scopedAccount} from './account-dashboard.js';
import {presentArena} from './lab/arena-store.mjs';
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
  const {rows:[quote]}=await db.query(`SELECT q.symbol,q.bid,q.ask,q.tick_at,q.received_at FROM treasury.account_quote q JOIN treasury.treasury_mt5_connection c ON c.id=q.connection_id JOIN treasury.treasury_mt5_device d ON d.id=c.device_id AND d.author_subject=c.author_subject WHERE c.author_subject=$1 AND c.environment='demo' AND c.status='verified_readonly' AND d.revoked_at IS NULL AND d.paired_at IS NOT NULL AND q.device_id=d.id AND ($2::uuid IS NULL OR c.id=$2) ORDER BY q.received_at DESC LIMIT 1`,[subject,row?.connection_id??null]);
  const {rows:ideas}=await db.query("SELECT created_at,payload #- '{screenshot,base64}' - 'files' AS payload FROM treasury.strategy_observation WHERE archived_at IS NULL AND author_subject=$1 AND payload->>'kind' IN ('strategy_research','human_observation','chart_annotation') ORDER BY created_at DESC LIMIT 8",[subject]);
  const {rows:drafts}=await db.query("SELECT r.created_at,r.payload FROM treasury.strategy_draft d JOIN treasury.strategy_draft_revision r ON r.draft_id=d.id AND r.revision=d.current_revision WHERE d.archived_at IS NULL AND d.created_by=$1 ORDER BY d.updated_at DESC LIMIT 5",[subject]);
  const now=Date.now(),tick=quote?Date.parse(quote.tick_at):NaN;
  return {schema:'treasury-research-snapshot-v1',asOf:new Date(now).toISOString(),mode:'read_only_manual_export',market:quote?{symbol:quote.symbol,bid:numeric(quote.bid),ask:numeric(quote.ask),tickAt:quote.tick_at,receivedAt:quote.received_at,fresh:Number.isFinite(tick)&&tick<=now+5000&&now-tick<=45000}:null,session:projectArena(row?presentArena(row):null),ideas:ideas.map(projectIdea),drafts:drafts.map(r=>({createdAt:r.created_at,title:bounded(r.payload?.title,120),idea:bounded(r.payload?.idea,1500),entry:bounded(r.payload?.entry,700),exit:bounded(r.payload?.exit,700)})),limitations:['Own account only; no other member input, no attachments','Snapshot, not a streaming feed; no market forecast or execution permission','Free text may contain personal information: review before sharing with any model']};
 });
}
