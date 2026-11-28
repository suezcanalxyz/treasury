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
 return scopedAccount(pool,subject,async db=>{
  if(body?.action==='pair'){
   const persistent=body.remember===true;
   const token=randomBytes(32).toString('base64url');
   await db.query("INSERT INTO treasury.local_research_node(subject,token_digest,expires_at) VALUES($1,$2,now()+$3::interval) ON CONFLICT(subject) DO UPDATE SET token_digest=excluded.token_digest,generation=gen_random_uuid(),expires_at=excluded.expires_at,revoked_at=NULL,last_seen_at=NULL,model=NULL,created_at=now()",[subject,digest(token),persistent?'90 days':'2 hours']);
   await db.query("UPDATE treasury.local_research_job SET status='cancelled',finished_at=now() WHERE subject=$1 AND status IN ('queued','running')",[subject]);return {token,expiresInMinutes:persistent?129600:120};
  }
  if(body?.action==='disconnect'){
   await db.query("UPDATE treasury.local_research_node SET revoked_at=now() WHERE subject=$1",[subject]);
   await db.query("UPDATE treasury.local_research_job SET status='cancelled',finished_at=now() WHERE subject=$1 AND status IN ('queued','running')",[subject]);return {ok:true};
  }
  if(body?.action!=='ask')await expire(db,subject);
  const {rows:[node]}=await db.query("SELECT generation,expires_at,last_seen_at,model,revoked_at,expires_at<=now() AS expired,(revoked_at IS NULL AND expires_at>now() AND last_seen_at>now()-interval '35 seconds') AS online FROM treasury.local_research_node WHERE subject=$1",[subject]);
  if(body?.action==='ask'){
   const question=validQuestion(body.question);
   // Lock node row so pair/disconnect cannot race submission.
   const {rows:[n]}=await db.query("SELECT generation FROM treasury.local_research_node WHERE subject=$1 AND revoked_at IS NULL AND expires_at>now() AND last_seen_at>now()-interval '35 seconds' FOR UPDATE",[subject]);
   if(!n)throw new RangeError('Connect the local agent first');
   await expire(db,subject);
   const {rows:[job]}=await db.query("INSERT INTO treasury.local_research_job(subject,generation,question) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id",[subject,n.generation,question]);
   if(!job)throw new RangeError('A research question is already active');return {id:job.id};
  }
  if(body)throw new RangeError('Invalid research action');
  const {rows:jobs}=await db.query("SELECT id,question,status,result,created_at,started_at,finished_at FROM treasury.local_research_job WHERE subject=$1 ORDER BY created_at DESC LIMIT 20",[subject]);
  return {node:node?{online:node.online,model:node.model,expiresAt:node.expires_at,lastSeenAt:node.last_seen_at,revoked:!!node.revoked_at,expired:node.expired}:null,jobs};
 });
}
export async function nodeAgent(pool,token,body){
 const hash=tokenDigest(token);if(!hash||!body||!['poll','finish','disconnect','pause'].includes(body.action))return null;
 if(body.action==='poll'&&!validLocalModel(body.model))throw new RangeError('Invalid model');
 if(body.action==='finish'&&(!uuid.test(body.id||'')||typeof body.ok!=='boolean'||typeof body.result!=='string'||body.result.length>16000))throw new RangeError('Invalid result');
 const db=await pool.connect();let claimed=null,subject=null,snapshot=null,persistent=false;
 try{
  await db.query('BEGIN');await db.query("SELECT set_config('treasury.local_node_digest',$1,true)",[hash]);
  const {rows:[n]}=await db.query("SELECT subject,generation FROM treasury.local_research_node WHERE token_digest=$1 AND revoked_at IS NULL AND expires_at>now()",[hash]);
  if(!n||n.subject!==process.env.TREASURY_ADMIN_SUBJECT&&!await hasWorkspaceMembership(db,n.subject)){await db.query('ROLLBACK');return null;}
  subject=n.subject;await scopeArena(db,subject);
  const {rows:[locked]}=await db.query("SELECT generation,(expires_at-created_at>interval '2 hours') AS persistent FROM treasury.local_research_node WHERE subject=$1 AND token_digest=$2 AND revoked_at IS NULL AND expires_at>now() FOR UPDATE",[subject,hash]);
  if(!locked){await db.query('ROLLBACK');return null;}
  await expire(db,subject);
  persistent=locked.persistent;
  if(body.action==='disconnect'||body.action==='pause'){
   await db.query("UPDATE treasury.local_research_node SET last_seen_at=NULL,revoked_at=CASE WHEN $2 THEN now() ELSE revoked_at END WHERE subject=$1",[subject,body.action==='disconnect'||!persistent]);
   await db.query("UPDATE treasury.local_research_job SET status='cancelled',finished_at=now() WHERE subject=$1 AND status IN ('queued','running')",[subject]);
  }else if(body.action==='poll'){
   await db.query("UPDATE treasury.local_research_node SET last_seen_at=now(),model=$2 WHERE subject=$1",[subject,body.model]);
   const {rows:[j]}=await db.query("UPDATE treasury.local_research_job SET status='running',started_at=now(),lease_until=now()+interval '12 minutes' WHERE subject=$1 AND generation=$2 AND status='queued' RETURNING id,question",[subject,locked.generation]);claimed=j??null;
   if(claimed){
    await db.query('SAVEPOINT research_snapshot');
    try{
     const context=await researchSnapshotForDb(db,subject);
     const {rows:prior}=await db.query(
      "SELECT question,left(result,900) AS answer FROM treasury.local_research_job WHERE subject=$1 AND status='completed' AND result IS NOT NULL ORDER BY created_at DESC LIMIT 3",
      [subject]
     );
     snapshot=compactResearchSnapshot({...context,conversation:prior.reverse()},body.model);
    }catch(error){
     await db.query('ROLLBACK TO SAVEPOINT research_snapshot');
     const message=error instanceof RangeError ? 'Research context exceeds the model limit' : 'Treasury could not load the research context';
     await db.query("UPDATE treasury.local_research_job SET status='failed',result=$2,finished_at=now(),lease_until=NULL WHERE id=$1",[claimed.id,message]);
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
