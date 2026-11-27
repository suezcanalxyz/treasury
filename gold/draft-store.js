import {randomUUID} from 'node:crypto';
import {validateDraft} from './draft-model.js';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export class DraftConflict extends Error {}
// Caller must supply an authenticated, authorized workspace member; never use request-body identity.
export async function saveDraft(pool,actor,{id=null,revision=0,draft}){
 if(typeof actor!=='string'||!actor||actor.length>200)throw new RangeError('actor');
 if(!Number.isSafeInteger(revision)||revision<0||revision>=2147483647||Boolean(id)!==Boolean(revision)||(id&&!uuid.test(id)))throw new RangeError('revision');
 const data=validateDraft(draft);
 const key=id||randomUUID();
 const db=await pool.connect();
 try{
  await db.query('BEGIN');
  if(!id)await db.query('INSERT INTO treasury.strategy_draft (id,created_by) VALUES ($1,$2)',[key,actor]);
  const {rows:[head]}=await db.query('SELECT current_revision FROM treasury.strategy_draft WHERE id=$1 AND created_by=$2 AND archived_at IS NULL FOR UPDATE',[key,actor]);
  if(!head||Number(head.current_revision)!==revision)throw new DraftConflict('Draft changed or unavailable');
  await db.query('INSERT INTO treasury.strategy_draft_revision (draft_id,revision,author_subject,payload) VALUES ($1,$2,$3,$4)',[key,revision+1,actor,JSON.stringify(data)]);
  await db.query('UPDATE treasury.strategy_draft SET current_revision=$2,updated_at=now() WHERE id=$1',[key,revision+1]);
  await db.query('COMMIT');
  return {id:key,revision:revision+1,status:'DRAFTED',draft:data};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();}
}
export async function listDrafts(db){
 const {rows}=await db.query('SELECT d.id,d.current_revision,d.updated_at,d.created_by,r.author_subject,r.payload FROM treasury.strategy_draft d JOIN treasury.strategy_draft_revision r ON r.draft_id=d.id AND r.revision=d.current_revision WHERE d.archived_at IS NULL ORDER BY d.updated_at DESC,d.id LIMIT 100');
 return rows.map(r=>({...r,status:'DRAFTED'}));
}
export async function readDraft(db,id){
 if(!uuid.test(id||''))throw new RangeError('id');
 const {rows}=await db.query('SELECT r.revision,r.author_subject,r.payload,r.created_at,d.created_by FROM treasury.strategy_draft_revision r JOIN treasury.strategy_draft d ON d.id=r.draft_id WHERE d.id=$1 AND d.archived_at IS NULL ORDER BY r.revision DESC LIMIT 100',[id]);
 return rows.length?{id,owner:rows[0].created_by,status:'DRAFTED',revisions:rows}:null;
}

export async function archiveDraft(db,actor,id,revision){
 if(!uuid.test(id||'')||!Number.isSafeInteger(revision)||revision<1)throw new RangeError('Invalid draft');
 const result=await db.query('UPDATE treasury.strategy_draft SET archived_at=now() WHERE id=$1 AND created_by=$2 AND current_revision=$3 AND archived_at IS NULL',[id,actor,revision]);
 if(!result.rowCount)throw new DraftConflict('Draft changed or unavailable');
}
