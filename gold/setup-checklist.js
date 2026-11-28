import {scopedAccount} from './account-dashboard.js';
export function checklistStates(row={}){
 const step=(state,detail)=>({state,detail});
 return {
  identity:step('complete','Signed in'),
  market:row.paired?step('complete','Device paired'):step('pending','Pair a device'),
  feed:row.fresh?step('complete','Fresh XAUUSD feed'):row.feed_seen?step('attention','Feed previously verified · reconnect'):step('pending','Waiting for verified feed'),
  demo:row.active_demo?step('complete','Demo running'):row.demo_started?step('complete','Demo started previously · currently offline'):step('pending','Start first demo'),
  ai:row.ai_online?step('complete','Research Agent online'):row.ai_seen?step('attention','Research Agent previously connected · reconnect'):step('optional','Optional · connect local AI'),
  builder:row.has_strategy?step('complete','Strategy contribution saved'):step('pending','Save a strategy hypothesis'),
  results:row.closed_demo?step('complete','Completed session available in history'):step('pending','Finish first demo')
 };
}
export async function setupChecklist(pool,subject){
 return scopedAccount(pool,subject,async db=>{
 const {rows:[r]}=await db.query(`SELECT
 EXISTS(SELECT 1 FROM treasury.treasury_mt5_device d WHERE d.author_subject=$1 AND d.paired_at IS NOT NULL AND d.revoked_at IS NULL) AS paired,
 EXISTS(SELECT 1 FROM treasury.treasury_mt5_connection c JOIN treasury.treasury_mt5_device d ON d.id=c.device_id AND d.author_subject=c.author_subject JOIN treasury.account_quote q ON q.connection_id=c.id AND q.device_id=d.id WHERE c.author_subject=$1 AND c.status='verified_readonly' AND d.revoked_at IS NULL AND d.paired_at IS NOT NULL AND q.symbol='XAUUSD' AND c.wallet_observed_at>now()-interval '45 seconds' AND q.tick_at>now()-interval '45 seconds') AS fresh,
 EXISTS(SELECT 1 FROM treasury.treasury_mt5_connection c JOIN treasury.account_quote q ON q.connection_id=c.id WHERE c.author_subject=$1 AND q.symbol='XAUUSD') AS feed_seen,
 (EXISTS(SELECT 1 FROM treasury.gold_arena WHERE author_subject=$1 AND stopped_at IS NULL) OR EXISTS(SELECT 1 FROM treasury.treasury_demo WHERE author_subject=$1 AND market_source='live_quote' AND stopped_at IS NULL)) AS active_demo,
 (EXISTS(SELECT 1 FROM treasury.gold_arena WHERE author_subject=$1) OR EXISTS(SELECT 1 FROM treasury.treasury_demo WHERE author_subject=$1 AND market_source='live_quote')) AS demo_started,
 (EXISTS(SELECT 1 FROM treasury.gold_arena WHERE author_subject=$1 AND stopped_at IS NOT NULL) OR EXISTS(SELECT 1 FROM treasury.treasury_demo WHERE author_subject=$1 AND market_source='live_quote' AND stopped_at IS NOT NULL)) AS closed_demo,
 EXISTS(SELECT 1 FROM treasury.local_research_node WHERE subject=$1 AND revoked_at IS NULL AND (trusted_at IS NOT NULL OR (NOT trust_requested AND expires_at>now())) AND last_seen_at>now()-interval '35 seconds') AS ai_online,
 (EXISTS(SELECT 1 FROM treasury.local_research_node WHERE subject=$1 AND last_seen_at IS NOT NULL) OR EXISTS(SELECT 1 FROM treasury.local_research_job WHERE subject=$1 AND status='completed')) AS ai_seen,
 (EXISTS(SELECT 1 FROM treasury.strategy_observation WHERE author_subject=$1 AND archived_at IS NULL) OR EXISTS(SELECT 1 FROM treasury.strategy_draft WHERE created_by=$1 AND archived_at IS NULL) OR EXISTS(SELECT 1 FROM treasury.strategy_library_revision WHERE author_subject=$1)) AS has_strategy`,[subject]);
 return {ok:true,steps:checklistStates(r),asOf:new Date().toISOString()};
 });
}
