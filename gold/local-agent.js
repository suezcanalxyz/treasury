import {getMacroSeries} from './lab/chat-macro-series.mjs';
import {hourlyQuestion,parseHourlyBrief,applyHourlyProposal,readOwnedDraft,hourlyEvidenceKey} from './hourly-agent.js';
import {getMacroHeadlines} from './market-headlines.js';
import {randomBytes,createHash} from 'node:crypto';
import {scopedAccount} from './account-dashboard.js';
import {scopeArena} from './lab/arena-store.mjs';
import {researchSnapshotForDb,compactResearchSnapshot} from './local-research-snapshot.js';
import {hasWorkspaceMembership} from './auth.js';
const digest=s=>createHash('sha256').update(s).digest('hex');
export const validLocalModel=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9._/-]{0,100}:[A-Za-z0-9][A-Za-z0-9._-]{0,50}$/.test(v)&&!/embed|rerank/i.test(v);
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function validQuestion(v){if(typeof v!=='string'||!v.trim()||v.length>2000)throw new RangeError('Question must contain 1–2000 characters');return v.trim();}
export function tokenDigest(v){if(typeof v!=='string'||!(/^[A-Za-z0-9_-]{43}$/).test(v))return null;return digest(v);}
async function expire(db,subject){await db.query("UPDATE treasury.local_research_job SET status='failed',result='Request expired or connection interrupted',finished_at=now() WHERE subject=$1 AND ((status='running' AND lease_until<now()) OR (status='queued' AND created_at<now()-interval '15 minutes'))",[subject]);}
export async function browserAgent(pool,subject,body=null){
 if(body?.action==='approve_hourly'){
  if(!uuid.test(body.id||'')||body.approved!==true)throw new RangeError('Explicit approval required');
  const proposal=await scopedAccount(pool,subject,async db=>{
   const {rows:[job]}=await db.query("SELECT result FROM treasury.local_research_job WHERE id=$1 AND subject=$2 AND kind='hourly' AND status='completed' AND finished_at>now()-interval '24 hours'",[body.id,subject]);
   return parseHourlyBrief(job?.result)?.proposal;
  });
  if(!proposal)throw new RangeError('This proposal is unavailable or expired');
  const draft=await applyHourlyProposal(pool,subject,proposal);
  return {id:draft.id,revision:draft.revision};
 }
 return scopedAccount(pool,subject,async db=>{
  if(body?.action==='background'){
   if(typeof body.enabled!=='boolean')throw new RangeError('Invalid background setting');
   const {rowCount}=await db.query("UPDATE treasury.local_research_node SET background_enabled=$2 WHERE subject=$1 AND revoked_at IS NULL AND (trusted_at IS NOT NULL OR expires_at>now()) AND (NOT $2 OR background_capable)",[subject,body.enabled]);
   if(!rowCount)throw new RangeError('Update and reconnect the local research agent first');
   return {enabled:body.enabled};
  }
  if(body?.action==='pair'){
   const persistent=body.remember===true;
   const trust=persistent&&body.protocol===2;
   const token=randomBytes(32).toString('base64url');
   await db.query("INSERT INTO treasury.local_research_node(subject,token_digest,expires_at,trust_requested) VALUES($1,$2,now()+$3::interval,$4) ON CONFLICT(subject) DO UPDATE SET token_digest=excluded.token_digest,generation=gen_random_uuid(),expires_at=excluded.expires_at,trust_requested=excluded.trust_requested,trusted_at=NULL,session_digest=NULL,session_expires_at=NULL,revoked_at=NULL,last_seen_at=NULL,model=NULL,background_capable=false,background_enabled=false,created_at=now()",[subject,digest(token),trust?'10 minutes':persistent?'90 days':'2 hours',trust]);
   await db.query("UPDATE treasury.local_research_job SET status='cancelled',finished_at=now() WHERE subject=$1 AND status IN ('queued','running')",[subject]);return {token,expiresInMinutes:trust?10:persistent?129600:120,trustRequested:trust};
  }
  if(body?.action==='disconnect'){
   await db.query("UPDATE treasury.local_research_node SET revoked_at=now(),session_digest=NULL,session_expires_at=NULL WHERE subject=$1",[subject]);
   await db.query("UPDATE treasury.local_research_job SET status='cancelled',finished_at=now() WHERE subject=$1 AND status IN ('queued','running')",[subject]);return {ok:true};
  }
  if(body?.action!=='ask')await expire(db,subject);
  const {rows:[node]}=await db.query("SELECT generation,expires_at,last_seen_at,model,revoked_at,background_enabled,background_capable,trusted_at,trust_requested,(trusted_at IS NULL AND expires_at<=now()) AS expired,(revoked_at IS NULL AND (trusted_at IS NOT NULL OR (NOT trust_requested AND expires_at>now())) AND last_seen_at>now()-interval '35 seconds') AS online FROM treasury.local_research_node WHERE subject=$1",[subject]);
  if(body?.action==='ask'){
   const question=validQuestion(body.question);
   // Lock node row so pair/disconnect cannot race submission.
   const {rows:[n]}=await db.query("SELECT generation FROM treasury.local_research_node WHERE subject=$1 AND revoked_at IS NULL AND (trusted_at IS NOT NULL OR (NOT trust_requested AND expires_at>now())) AND last_seen_at>now()-interval '35 seconds' FOR UPDATE",[subject]);
   if(!n)throw new RangeError('Connect the local agent first');
   await expire(db,subject);
   const {rows:[job]}=await db.query("INSERT INTO treasury.local_research_job(subject,generation,question) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id",[subject,n.generation,question]);
   if(!job)throw new RangeError('A research question is already active');return {id:job.id};
  }
  if(body)throw new RangeError('Invalid research action');
  const {rows:jobs}=await db.query("SELECT id,question,status,result,created_at,started_at,finished_at FROM treasury.local_research_job WHERE subject=$1 AND kind='chat' ORDER BY created_at DESC LIMIT 20",[subject]);
  const {rows:[hourly]}=await db.query("SELECT id,status,result,created_at,finished_at FROM treasury.local_research_job WHERE subject=$1 AND kind='hourly' ORDER BY created_at DESC LIMIT 1",[subject]);
  const brief=hourly?.status==='completed'?parseHourlyBrief(hourly.result):null;
  if(brief?.proposal){
   const draft=await readOwnedDraft(db,subject,brief.proposal.draftId);
   if(Number(draft?.current_revision)!==brief.proposal.revision||draft.payload[brief.proposal.field]!==brief.proposal.before)brief.proposal=null;
   else brief.proposal.title=draft.payload.title;
  }
  return {background:{enabled:node?.background_enabled===true,capable:node?.background_capable===true,latest:hourly?{id:hourly.id,status:hourly.status,createdAt:hourly.created_at,finishedAt:hourly.finished_at,brief}:null},node:node?{online:node.online,model:node.model,expiresAt:node.trusted_at?null:node.expires_at,trusted:!!node.trusted_at,pendingTrust:node.trust_requested&&!node.trusted_at,lastSeenAt:node.last_seen_at,revoked:!!node.revoked_at,expired:node.expired}:null,jobs};
 });
}
export async function nodeAgent(pool,token,body,{headlines=getMacroHeadlines,macro=getMacroSeries}={}){
 const hash=tokenDigest(token);if(!hash||!body||!['exchange','session','poll','heartbeat','finish','disconnect','pause'].includes(body.action))return null;
 if(body.action==='exchange'&&(typeof body.deviceDigest!=='string'||!/^[a-f0-9]{64}$/.test(body.deviceDigest)||body.deviceDigest===hash))throw new RangeError('Invalid device credential');
 if(['poll','heartbeat'].includes(body.action)&&!validLocalModel(body.model))throw new RangeError('Invalid model');
 if(body.action==='finish'&&(!uuid.test(body.id||'')||typeof body.ok!=='boolean'||typeof body.result!=='string'||body.result.length>16000))throw new RangeError('Invalid result');
 const db=await pool.connect();let claimed=null,subject=null,snapshot=null,persistent=false;
 try{
  await db.query('BEGIN');await db.query("SELECT set_config('treasury.local_node_digest',$1,true)",[hash]);
  const auth=(digestParam,actionParam)=>`revoked_at IS NULL AND (CASE WHEN ${actionParam}='exchange' THEN trust_requested AND trusted_at IS NULL AND token_digest=${digestParam} AND expires_at>now() WHEN ${actionParam}='session' THEN trusted_at IS NOT NULL AND token_digest=${digestParam} ELSE (NOT trust_requested AND trusted_at IS NULL AND token_digest=${digestParam} AND expires_at>now()) OR (trusted_at IS NOT NULL AND session_digest=${digestParam} AND session_expires_at>now()) END)`;
  const {rows:[n]}=await db.query("SELECT subject,generation FROM treasury.local_research_node WHERE "+auth('$1','$2'),[hash,body.action]);
  if(!n||n.subject!==process.env.TREASURY_ADMIN_SUBJECT&&!await hasWorkspaceMembership(db,n.subject)){await db.query('ROLLBACK');return null;}
  subject=n.subject;await scopeArena(db,subject);
  const {rows:[locked]}=await db.query("SELECT generation,(trusted_at IS NOT NULL OR expires_at-created_at>interval '2 hours') AS persistent,background_enabled FROM treasury.local_research_node WHERE subject=$1 AND "+auth('$2','$3')+" FOR UPDATE",[subject,hash,body.action]);
  if(!locked){await db.query('ROLLBACK');return null;}
  if(body.action==='exchange'){
   await db.query("UPDATE treasury.local_research_node SET token_digest=$2,trusted_at=now(),expires_at=now(),session_digest=NULL,session_expires_at=NULL WHERE subject=$1",[subject,body.deviceDigest]);
   await db.query('COMMIT');return {ok:true,trusted:true};
  }
  if(body.action==='session'){
   const sessionToken=randomBytes(32).toString('base64url');
   await db.query("UPDATE treasury.local_research_node SET session_digest=$2,session_expires_at=now()+interval '30 minutes' WHERE subject=$1",[subject,digest(sessionToken)]);
   await db.query('COMMIT');return {ok:true,sessionToken,expiresInSeconds:1800};
  }
  await expire(db,subject);
  persistent=locked.persistent;
  if(body.action==='disconnect'||body.action==='pause'){
   await db.query("UPDATE treasury.local_research_node SET last_seen_at=NULL,session_digest=NULL,session_expires_at=NULL,revoked_at=CASE WHEN $2 THEN now() ELSE revoked_at END WHERE subject=$1",[subject,body.action==='disconnect'||!persistent]);
   await db.query("UPDATE treasury.local_research_job SET status='cancelled',finished_at=now() WHERE subject=$1 AND status IN ('queued','running')",[subject]);
  }else if(body.action==='heartbeat'){
   await db.query('UPDATE treasury.local_research_node SET last_seen_at=now() WHERE subject=$1 AND model=$2',[subject,body.model]);
  }else if(body.action==='poll'){
   await db.query("UPDATE treasury.local_research_node SET last_seen_at=now(),model=$2,background_capable=$3 WHERE subject=$1",[subject,body.model,body.background===true]);
   const startup=body.startup===true&&body.background===true;
   if((locked.background_enabled||startup)&&body.background===true){
    await db.query(`INSERT INTO treasury.local_research_job(subject,generation,kind,question)
      SELECT $1,$2,'hourly',$3
      WHERE NOT EXISTS(SELECT 1 FROM treasury.local_research_job WHERE subject=$1 AND kind='hourly' AND created_at>=date_trunc('hour',now()))
      AND NOT EXISTS(SELECT 1 FROM treasury.local_research_job WHERE subject=$1 AND status IN ('queued','running'))
      ON CONFLICT DO NOTHING`,[subject,locked.generation,hourlyQuestion]);
   }
   const {rows:[j]}=await db.query("UPDATE treasury.local_research_job SET status='running',started_at=now(),lease_until=now()+interval '12 minutes' WHERE id=(SELECT q.id FROM treasury.local_research_job q WHERE q.subject=$1 AND q.generation=$2 AND q.status='queued' AND (q.kind='chat' OR $3) AND NOT EXISTS (SELECT 1 FROM treasury.local_research_job active WHERE active.subject=$1 AND active.generation=$2 AND active.status='running') ORDER BY CASE WHEN q.kind='chat' THEN 0 ELSE 1 END,q.created_at,q.id LIMIT 1 FOR UPDATE SKIP LOCKED) AND subject=$1 AND generation=$2 AND status='queued' RETURNING id,question,kind",[subject,locked.generation,body.background===true&&(locked.background_enabled===true||startup)]);claimed=j??null;
   if(claimed){
    await db.query('SAVEPOINT research_snapshot');
    try{
     const [news,series]=await Promise.all([headlines().catch(()=>({items:[],stale:true})),macro().catch(()=>[])]);
     const startupOnly=claimed.kind==='hourly'&&!locked.background_enabled;
     const context=startupOnly?{news,macro:series}:await researchSnapshotForDb(db,subject,news,series);
     if(claimed.kind==='hourly'){
      const {rows:[previous]}=await db.query("SELECT evidence_key,result,finished_at FROM treasury.local_research_job WHERE subject=$1 AND kind='hourly' AND status='completed' AND evidence_key IS NOT NULL ORDER BY finished_at DESC LIMIT 1",[subject]);
      const key=hourlyEvidenceKey(context);
      const lastBrief=parseHourlyBrief(previous?.result);
      await db.query("UPDATE treasury.local_research_job SET evidence_key=$2 WHERE id=$1 AND subject=$3 AND generation=$4",[claimed.id,key,subject,locked.generation]);
      if(lastBrief&&previous.evidence_key===key){
       const unchanged={summary:'No material change in verified evidence since the previous brief.',bullets:[],proposal:lastBrief.proposal};
       await db.query("UPDATE treasury.local_research_job SET status='completed',result=$2,finished_at=now(),lease_until=NULL WHERE id=$1 AND subject=$3 AND generation=$4",[claimed.id,JSON.stringify(unchanged),subject,locked.generation]);
       claimed=null;
      }else{
       if(startupOnly){snapshot={news:news.items?.slice(0,5),macro:series,scope:'Startup market brief. Cite dated evidence only. No strategy proposal.'};}
       else snapshot=compactResearchSnapshot({...context,priorBrief:lastBrief?{at:previous.finished_at,summary:lastBrief.summary,bullets:lastBrief.bullets}:null},body.model);
      }
     }else{
      const {rows:prior}=await db.query(
       "SELECT question,left(result,900) AS answer FROM treasury.local_research_job WHERE subject=$1 AND status='completed' AND kind='chat' AND result IS NOT NULL ORDER BY created_at DESC LIMIT 3",
       [subject]
      );
      snapshot=compactResearchSnapshot({...context,conversation:prior.reverse()},body.model);
     }
    }catch(error){
     await db.query('ROLLBACK TO SAVEPOINT research_snapshot');
     const message=error instanceof RangeError ? 'Research context exceeds the model limit' : 'Treasury could not load the research context';
     await db.query("UPDATE treasury.local_research_job SET status='failed',result=$2,finished_at=now(),lease_until=NULL WHERE id=$1 AND subject=$3 AND generation=$4",[claimed.id,message,subject,locked.generation]);
     console.error('Treasury research snapshot failed',{code:/^[0-9A-Z]{5}$/.test(error?.code??'')?error.code:undefined,type:error instanceof RangeError?'range':'snapshot'});
     claimed=null;
    }
    await db.query('RELEASE SAVEPOINT research_snapshot');
   }
  }else{
   const {rowCount}=await db.query("UPDATE treasury.local_research_job SET status=$4,result=$5,finished_at=now() WHERE id=$1 AND subject=$2 AND generation=$3 AND status='running' AND lease_until>now()",[body.id,subject,locked.generation,body.ok?'completed':'failed',body.result]);if(!rowCount)throw new RangeError('Request no longer active');
   await db.query("UPDATE treasury.local_research_node SET last_seen_at=now() WHERE subject=$1",[subject]);
  }
  await db.query('COMMIT');
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();}
 if(claimed){
  // Own-account snapshot only; no broker passwords, balance, credentials, files or other authors.
  return {persistent,job:{...claimed,snapshot}};
 }
 return {ok:true,persistent,job:null};
}
