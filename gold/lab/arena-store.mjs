import {nativeDemoEnabled,NATIVE_WALLET,nativeWalletStatus,presentNativeArena,getNativePreparation,startNativeArena} from './native-arena-store.mjs';
import {preparationStatus} from './demo-preparation.mjs';
import {loadCalibratedHistory} from './history-continuity.mjs';
import {resolveSelection} from './library-review.mjs';
import {advanceArena,arenaSelection,arenaSummary,brokerSeed,createArena,refreshArenaHistory} from './arena.mjs';
const UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
export async function scopeArena(db,subject){await db.query("SELECT set_config('treasury.lab_subject',$1,true)",[subject]);}
export async function arenaConnections(db,subject){
 const {rows}=await db.query("SELECT c.id,c.broker_server,c.wallet_observed_at,q.tick_at,(c.wallet_observed_at>now()-interval '45 seconds') AS wallet_ready FROM treasury.treasury_mt5_connection c JOIN treasury.treasury_mt5_device d ON d.id=c.device_id AND d.author_subject=c.author_subject AND d.paired_at IS NOT NULL AND d.revoked_at IS NULL LEFT JOIN treasury.account_quote q ON q.connection_id=c.id AND q.device_id=d.id WHERE c.author_subject=$1 AND c.environment='demo' AND c.status='verified_readonly' ORDER BY q.tick_at DESC NULLS LAST",[subject]);const native=await nativeWalletStatus(db);return native?[native,...rows]:rows;
}
export function presentArena(row){if(row?.state?.walletType==='native_virtual')return presentNativeArena(row);return row?{id:row.id,connectionId:row.connection_id,startedAt:row.started_at,stoppedAt:row.stopped_at,updatedAt:row.updated_at,...arenaSummary(row.state)}:null;}
export async function getDemoPreparation(db,subject,input){
 if(input.connectionId===NATIVE_WALLET||(!input.connectionId&&nativeDemoEnabled()))return getNativePreparation(db,subject,input);
 const {connectionId,ids,variant='baseline'}=input;
 if(!UUID.test(connectionId||'')||!['baseline','paper_optimized'].includes(variant)||!Array.isArray(ids)||!ids.length)throw new RangeError('Select a demo wallet and strategies');
 const wallets=await arenaConnections(db,subject),wallet=wallets.find(c=>c.id===connectionId);if(!wallet)throw new RangeError('Demo wallet not found');
 const definitions=await resolveSelection(db,ids,variant,input.revisions,{activeOnly:true}),at=Date.now();
 const history=await loadCalibratedHistory(db,connectionId,at,wallet.broker_server,definitions.some(s=>s.externalSilver===true));
 return preparationStatus(history,at,definitions,wallet.wallet_ready?Date.parse(wallet.tick_at):NaN);
}
export async function startArena(db,subject,input){
 if(input.connectionId===NATIVE_WALLET||(!input.connectionId&&nativeDemoEnabled()))return startNativeArena(db,subject,input);
 const {connectionId,family='ALL',desk='ALL',strategy='ALL',capital}=input;
 if(!UUID.test(connectionId||'')||!Number.isFinite(capital)||capital<100||capital>10000||Math.round(capital*100)/100!==capital)throw new RangeError('Select a demo feed and $100–10,000 per strategy');
 const ids=input.ids??arenaSelection(family,desk,strategy).map(x=>x.id);
 const variant=input.variant??'baseline';
 if(!['baseline','paper_v2','paper_v2_matched','paper_v3_research','paper_optimized'].includes(variant))throw new RangeError('Unknown paper variant');
 const definitions=await resolveSelection(db,ids,variant,input.revisions,{activeOnly:true});
 if(definitions.some(s=>s.family==="GOLD"))throw new RangeError("Original GOLD strategies are archived; select current research strategies");
 const {rows:[wallet]}=await db.query("SELECT c.id,q.tick_at,c.broker_server,now() AS start_at FROM treasury.treasury_mt5_connection c JOIN treasury.treasury_mt5_device d ON d.id=c.device_id AND d.author_subject=c.author_subject LEFT JOIN treasury.account_quote q ON q.connection_id=c.id AND q.device_id=d.id WHERE c.id=$1 AND c.author_subject=$2 AND c.environment='demo' AND c.status='verified_readonly' AND c.wallet_observed_at>now()-interval '45 seconds' AND d.revoked_at IS NULL AND d.paired_at IS NOT NULL",[connectionId,subject]);
 if(!wallet)throw new RangeError('Demo connector must be online');
 const {rows:classic}=await db.query('SELECT id FROM treasury.treasury_demo WHERE author_subject=$1 AND stopped_at IS NULL LIMIT 1',[subject]);if(classic.length)throw new RangeError('Stop the existing classic demo first');
 const at=Date.parse(wallet.start_at);
 const history=await loadCalibratedHistory(db,connectionId,at,wallet.broker_server,definitions.some(s=>s.externalSilver===true));
 if(input.requirePrepared===true&&!preparationStatus(history,at,definitions,Date.parse(wallet.tick_at)).ready)throw new RangeError('Demo data not ready. Keep Treasury Connect running and wait for detection.');
 const state=createArena({ids,capital,at,definitions});if(variant==='paper_v2'){state.mode='paper_v2_exploratory';state.researchUnlimitedTrades=true;}else if(variant==='paper_v2_matched'){state.mode='paper_v2_matched';state.researchMatchedRisk=true;}else if(variant==='paper_v3_research'){state.mode='paper_v3_research';state.researchMatchedRisk=true;}else if(variant==='paper_optimized'){state.mode='paper_optimized';state.researchMatchedRisk=true;state.startupPolicy='latest_closed_v1';state.adaptivePolicy='adaptive_v1';}refreshArenaHistory(state,history,at);
 const {rows:[row]}=await db.query("INSERT INTO treasury.gold_arena(author_subject,connection_id,state,started_at) VALUES($1,$2,$3,$4) ON CONFLICT (author_subject) WHERE stopped_at IS NULL DO NOTHING RETURNING *",[subject,connectionId,JSON.stringify(state),new Date(at)]);
 if(!row)throw new RangeError('Stop the existing arena first');return presentArena(row);
}
// Scope and transaction are set by caller. One checkpoint per 30 seconds; process ALL
// stored sampled quotes after the checkpoint, not just the latest quote.
export async function advanceActiveArena(db,subject,connectionId,tick){
 const {rows:[row]}=await db.query("SELECT * FROM treasury.gold_arena WHERE author_subject=$1 AND connection_id=$2 AND stopped_at IS NULL AND updated_at<=now()-interval '30 seconds' FOR UPDATE SKIP LOCKED",[subject,connectionId]);
 if(!row)return false;
 const state=row.state;
 const {rows}=await db.query("SELECT tick_at,bid,ask FROM treasury.account_quote_history WHERE connection_id=$1 AND symbol='XAUUSD' AND tick_at>$2 AND tick_at<=$3 ORDER BY tick_at LIMIT 2500",[connectionId,new Date(state.lastTick),tick]);
 if(rows.length&&(!state.historyPolicy||Date.parse(rows[0].tick_at)-state.historyPolicy.refreshedAt>=(state.startupPolicy==='latest_closed_v1'?30000:60000))){
  const cursor=state.lastTick;
  const {rows:[conn]}=await db.query('SELECT broker_server FROM treasury.treasury_mt5_connection WHERE id=$1 AND author_subject=$2',[connectionId,subject]);
  const history=await loadCalibratedHistory(db,connectionId,cursor,conn?.broker_server,state.legs.some(l=>l.definition?.externalSilver===true));
  refreshArenaHistory(state,history,cursor);
 }
 for(const q of rows)advanceArena(state,{at:Date.parse(q.tick_at),bid:Number(q.bid),ask:Number(q.ask)});
 if(rows.length)await db.query('UPDATE treasury.gold_arena SET state=$2,updated_at=now() WHERE id=$1',[row.id,JSON.stringify(state)]);
 return rows.length>0;
}
export async function stopArena(db,subject){
 const {rows:[row]}=await db.query("UPDATE treasury.gold_arena SET stopped_at=now(),updated_at=now() WHERE author_subject=$1 AND stopped_at IS NULL RETURNING *",[subject]);
 // Stops observations at the last checkpoint; open positions remain explicitly marked, not filled.
 return presentArena(row);
}
