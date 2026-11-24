import {randomUUID,randomBytes} from 'node:crypto';
import {accountIdentity} from './device-pairing.js';
import {authorizeAccountFeed} from './account-feed.js';
import {evaluateExecutionSignal} from './execution-signal.js';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const enabled=environment=>process.env.TREASURY_BROKER_EXECUTION_ENABLED==='true'&&(environment==='demo'||(environment==='live'&&process.env.TREASURY_LIVE_EXECUTION_ENABLED==='true'));
const millis=v=>new Date(v).getTime();
const cleanNumber=v=>typeof v==='number'&&Number.isFinite(v);
function snapshot(value){
 if(value?.reconciled!==true||!cleanNumber(value.realized)||!cleanNumber(value.unrealized)||!cleanNumber(value.lastExit)||typeof value.externalExposure!=='boolean')return {reconciled:false};
 const p=value.position;
 if(p!==null&&(!/^[0-9]{1,20}$/.test(String(p?.ticket))||!['long','short'].includes(p.side)||!cleanNumber(p.volume)||p.volume<=0))return {reconciled:false};
 return {reconciled:true,realized:value.realized,unrealized:value.unrealized,lastExit:value.lastExit,externalExposure:value.externalExposure,position:p?{ticket:String(p.ticket),side:p.side,volume:p.volume}:null};
}
export async function startBrokerSession(db,subject,input){
 const environment=input.environment,connection=input.connectionId,capital=Number(input.capital),strategy=input.strategyId,revision=Number(input.revision);
 if(!enabled(environment))throw new RangeError('Broker execution feature disabled');
 if(!uuid.test(connection||'')||!uuid.test(strategy||'')||!Number.isInteger(revision)||revision<1||!Number.isFinite(capital)||capital<100||capital>1000000||input.confirmation!==('START '+environment.toUpperCase()))throw new RangeError('Explicit execution confirmation required');
 const {rows:[row]}=await db.query(`SELECT c.id,c.device_id,c.environment,c.wallet_snapshot,s.settings,a.evidence
 FROM treasury.treasury_mt5_connection c JOIN treasury.treasury_mt5_device d ON d.id=c.device_id AND d.author_subject=c.author_subject
 JOIN treasury.account_quote q ON q.connection_id=c.id AND q.device_id=d.id
 JOIN treasury.treasury_strategy_revision s ON s.strategy_id=$4 AND s.revision=$5 AND s.author_subject=c.author_subject
 JOIN treasury.strategy_paper_approval a ON a.strategy_id=s.strategy_id AND a.revision=s.revision AND a.author_subject=c.author_subject
 WHERE c.id=$1 AND c.author_subject=$2 AND c.environment=$3 AND c.status='verified_readonly' AND d.revoked_at IS NULL AND d.paired_at IS NOT NULL
 AND c.wallet_observed_at>now()-interval '30 seconds' AND q.tick_at>now()-interval '30 seconds'
 AND s.revision=(SELECT max(revision) FROM treasury.treasury_strategy_revision WHERE strategy_id=s.strategy_id)`,[connection,subject,environment,strategy,revision]);
 const wallet=row?.wallet_snapshot;
 if(!row||wallet?.currency!=='USD'||!['fixture','completed_paper'].includes(row.evidence)||(environment==='live'&&row.evidence!=='completed_paper')||Number(row.settings?.macroPauseMinutes)>0||capital>Math.min(Number(wallet.balance),Number(wallet.equity),Number(wallet.freeMargin)))throw new RangeError('Account or strategy is not eligible for broker execution');
 const id=randomUUID(),magic=randomBytes(6).readUIntBE(0,6)||1;
 await db.query('INSERT INTO treasury.broker_execution_session(id,author_subject,connection_id,device_id,environment,strategy_id,revision,capital_usd,magic) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,subject,connection,row.device_id,environment,strategy,revision,capital,magic]);
 return {id,status:'requested'};
}
export async function stopBrokerSession(db,subject,id){
 if(!uuid.test(id||''))throw new RangeError('Invalid session');
 const {rowCount}=await db.query("UPDATE treasury.broker_execution_session SET status=CASE WHEN status='requested' THEN 'stopped' ELSE 'stopping' END,stopped_at=CASE WHEN status='requested' THEN now() ELSE stopped_at END WHERE id=$1 AND author_subject=$2 AND stopped_at IS NULL AND status IN ('requested','running','stopping')",[id,subject]);
 if(!rowCount)throw new RangeError('Session unavailable');
}
export async function listBrokerSessions(db,subject){
 const {rows}=await db.query(`SELECT b.id,b.connection_id,b.environment,b.status,b.capital_usd,b.requested_at,b.stopped_at,b.last_heartbeat_at,b.attention_reason,b.broker_state,s.title
 FROM treasury.broker_execution_session b JOIN treasury.treasury_strategy_revision s ON s.strategy_id=b.strategy_id AND s.revision=b.revision
 WHERE b.author_subject=$1 ORDER BY (b.stopped_at IS NULL) DESC,b.requested_at DESC LIMIT 30`,[subject]);
 return rows;
}
function view(row,identity){
 return {id:row.id,environment:row.environment,account:{login:identity.login,server:identity.server,tradeMode:identity.environment==='demo'?0:2},magic:Number(row.magic),capital:Number(row.capital_usd),startedAt:millis(row.requested_at),status:row.status,title:row.title,armedUntil:row.armed_until?millis(row.armed_until):null,attentionReason:row.attention_reason};
}
async function queue(db,row,intent){
 const id=randomUUID();
 const payload={...intent,maxSlippageUsd:row.settings.maxSlippageUsd};
 await db.query("INSERT INTO treasury.broker_execution_command(id,session_id,action,payload,expires_at) VALUES($1,$2,$3,$4,now()+interval '10 seconds')",[id,row.id,intent.action,JSON.stringify(payload)]);
}
export async function brokerDeviceAction(pool,credential,input){
 const identity=accountIdentity(input.account);
 // Disabled modes never dispatch orders. Existing sessions remain visible for manual review.
 if(!enabled(identity.environment))return {session:null,command:null,disabled:true};
 const db=await pool.connect();
 try{
  await db.query('BEGIN');
  const device=await authorizeAccountFeed(db,credential,identity);
  if(!device)throw new RangeError('Device not authorized for account');
  const {rows:[row]}=await db.query(`SELECT b.*,s.settings,s.title FROM treasury.broker_execution_session b
   JOIN treasury.treasury_strategy_revision s ON s.strategy_id=b.strategy_id AND s.revision=b.revision
   WHERE b.connection_id=$1 AND b.device_id=$2 AND b.author_subject=$3 AND b.environment=$4 AND b.stopped_at IS NULL FOR UPDATE OF b`,[device.connection_id,device.device_id,device.author_subject,identity.environment]);
  if(!row){await db.query('COMMIT');return {session:null,command:null};}
  const finish=async(command=null)=>{await db.query('COMMIT');return {session:view(row,identity),command};};
  if(input.action==='execution-arm'){
   if(input.sessionId!==row.id||input.confirmation!=='ARM '+identity.environment.toUpperCase()||row.status!=='requested')throw new RangeError('Invalid local arm');
   const {rows:[updated]}=await db.query("UPDATE treasury.broker_execution_session SET status='running',armed_until=now()+interval '8 hours',last_heartbeat_at=now() WHERE id=$1 RETURNING armed_until",[row.id]);
   row.status='running';row.armed_until=updated.armed_until;return finish();
  }
  if(input.action==='execution-ack'){
   if(input.sessionId!==row.id||!uuid.test(input.commandId||''))throw new RangeError('Invalid acknowledgement');
   const status=input.result?.status;
   if(!['succeeded','rejected','uncertain'].includes(status))throw new RangeError('Invalid result');
   const safe={status,reason:String(input.result.reason||'').slice(0,200)};
   for(const k of ['order','deal','retcode','volume','price'])if(input.result[k]!=null)safe[k]=String(input.result[k]).slice(0,40);
   const {rowCount}=await db.query("UPDATE treasury.broker_execution_command SET state=$3,result=$4,completed_at=now() WHERE id=$1 AND session_id=$2 AND state='claimed'",[input.commandId,row.id,status,JSON.stringify(safe)]);
   if(rowCount&&status!=='succeeded'){row.status='attention';row.attention_reason=safe.reason||status;await db.query("UPDATE treasury.broker_execution_session SET status='attention',attention_reason=$2 WHERE id=$1",[row.id,row.attention_reason]);}
   return finish();
  }
  if(input.action!=='execution-poll')throw new RangeError('Invalid execution action');
  if(input.sessionId!==row.id)return finish(); // discover session without changing it
  const current=snapshot(input.snapshot);
  await db.query('UPDATE treasury.broker_execution_session SET broker_state=$2,last_heartbeat_at=now() WHERE id=$1',[row.id,JSON.stringify(current)]);
  const {rowCount:expired}=await db.query("UPDATE treasury.broker_execution_command SET state='uncertain',completed_at=now() WHERE session_id=$1 AND state='claimed' AND claimed_at<now()-interval '30 seconds'",[row.id]);
  if(expired){row.status='attention';row.attention_reason='Unacknowledged order; reconcile broker history';await db.query("UPDATE treasury.broker_execution_session SET status='attention',attention_reason=$2 WHERE id=$1",[row.id,row.attention_reason]);}
  if(row.status==='attention'||row.status==='requested')return finish();
  if(input.localReady!==true){row.status='attention';row.attention_reason='Local execution lease missing; reconcile before resuming';await db.query("UPDATE treasury.broker_execution_session SET status='attention',attention_reason=$2 WHERE id=$1",[row.id,row.attention_reason]);return finish();}
  if(row.status==='running'&&(!row.armed_until||millis(row.armed_until)<=Date.now())){
   row.status='attention';row.attention_reason='Local execution lease expired';await db.query("UPDATE treasury.broker_execution_session SET status='attention',attention_reason=$2 WHERE id=$1",[row.id,row.attention_reason]);return finish();
  }
  await db.query("UPDATE treasury.broker_execution_command SET state='canceled',completed_at=now() WHERE session_id=$1 AND state='pending' AND (expires_at<=now() OR ($2='stopping' AND action='open'))",[row.id,row.status]);
  const {rows:[inflight]}=await db.query("SELECT id FROM treasury.broker_execution_command WHERE session_id=$1 AND state IN ('pending','claimed')",[row.id]);
  if(!inflight&&current.reconciled){
   if(row.status==='stopping'){
    if(!current.position){row.status='stopped';await db.query("UPDATE treasury.broker_execution_session SET status='stopped',stopped_at=now() WHERE id=$1",[row.id]);return finish();}
    if(row.armed_until&&millis(row.armed_until)>Date.now())await queue(db,row,{action:'close',ticket:current.position.ticket,reason:'manual_stop'});
   }else{
    const {rows:[q]}=await db.query("SELECT bid,ask,tick_at FROM treasury.account_quote WHERE connection_id=$1 AND device_id=$2 AND tick_at>now()-interval '30 seconds'",[row.connection_id,row.device_id]);
    if(q){
     const next=evaluateExecutionSignal(row.engine_state,row.settings,{at:millis(q.tick_at),bid:Number(q.bid),ask:Number(q.ask)},current,Number(row.capital_usd));
     await db.query('UPDATE treasury.broker_execution_session SET engine_state=$2 WHERE id=$1',[row.id,JSON.stringify(next.state)]);
     if(next.intent)await queue(db,row,next.intent);
    }
   }
  }
  if(!current.reconciled||!row.armed_until||millis(row.armed_until)<=Date.now())return finish();
  const {rows:[cmd]}=await db.query(`UPDATE treasury.broker_execution_command SET state='claimed',claimed_at=now()
   WHERE id=(SELECT id FROM treasury.broker_execution_command WHERE session_id=$1 AND state='pending' AND expires_at>now() AND ($2='running' OR action='close') ORDER BY created_at LIMIT 1 FOR UPDATE)
   RETURNING id,action,payload,expires_at`,[row.id,row.status]);
  return finish(cmd?{id:cmd.id,sessionId:row.id,action:cmd.action,payload:cmd.payload,expiresAt:millis(cmd.expires_at)}:null);
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();}
}
