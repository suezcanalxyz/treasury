import {randomUUID} from 'node:crypto';
import {DraftConflict} from './draft-store.js';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const validId=v=>typeof v==='string'&&uuid.test(v);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function scoped(pool,actor,fn){
 if(typeof actor!=='string'||!actor||actor.length>200)throw new RangeError('Actor');
 const db=await pool.connect();
 try{await db.query('BEGIN');await db.query("SELECT set_config('treasury.lab_subject',$1,true)",[actor]);const result=await fn(db);await db.query('COMMIT');return result;}
 catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();}
}
export async function readConversation(pool,actor,id){
 if(!validId(id))throw new RangeError('Invalid draft');
 return scoped(pool,actor,async db=>{
  const {rows:[head]}=await db.query('SELECT current_revision FROM treasury.strategy_draft WHERE id=$1 AND created_by=$2 AND archived_at IS NULL',[id,actor]);
  if(!head)return null;
  const {rows}=await db.query("SELECT id,source_revision,request,reply,state,created_at,updated_at FROM treasury.strategy_conversation WHERE draft_id=$1 AND author_subject=$2 ORDER BY created_at DESC,id DESC LIMIT 100",[id,actor]);
  return {draftId:id,revision:head.current_revision,messages:rows.reverse(),executionEnabled:false};
 });
}
export async function sendConversation(pool,actor,{id,revision,requestId,request}){
 if(!validId(id)||!validId(requestId)||!Number.isSafeInteger(revision)||revision<1||typeof request!=='string'||!request.trim()||request.trim().length>4000)throw new RangeError('Enter a message of 1–4000 characters.');
 request=request.trim();
 return scoped(pool,actor,async db=>{
  const {rows:[head]}=await db.query('SELECT current_revision FROM treasury.strategy_draft WHERE id=$1 AND created_by=$2 AND archived_at IS NULL FOR UPDATE',[id,actor]);
  if(!head)return null;
  const {rows:[existing]}=await db.query('SELECT id,source_revision,request,state FROM treasury.strategy_conversation WHERE id=$1 AND draft_id=$2 AND author_subject=$3',[requestId,id,actor]);
  if(existing){if(existing.source_revision!==revision||existing.request!==request)throw new DraftConflict('Message ID already used. Reload before sending.');return {id:existing.id,state:existing.state};}
  if(Number(head.current_revision)!==revision)throw new DraftConflict('Strategy updated. Reload and review its latest revision before sending.');
  const {rows:[count]}=await db.query("SELECT count(*)::int AS pending FROM treasury.strategy_conversation WHERE draft_id=$1 AND author_subject=$2 AND state IN ('queued','processing')",[id,actor]);
  if(Number(count?.pending)>=5)throw new DraftConflict('Five messages are awaiting research. Please wait for the next update.');
  const {rows:[created]}=await db.query("INSERT INTO treasury.strategy_conversation(id,draft_id,source_revision,author_subject,request) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING RETURNING id,state",[requestId,id,revision,actor,request]);
  if(!created)throw new DraftConflict('Message ID conflict. Reload before sending.');
  return created;
 });
}
export function renderConversation(id,revision){
 return '<section id="strategy-conversation" class="next-card conversation-card" data-draft="'+esc(id)+'" data-revision="'+esc(revision)+'"><header class="next-heading"><div><small data-text>CENTRAL RESEARCH</small><h2 data-text>Strategy conversation</h2><p data-text>Ask a question, clarify a rule or describe a setup. Your request is saved for the central research cycle; no local AI is required. Research only.</p></div><span id="conversation-status" role="status">Loading…</span></header><div id="conversation-messages" aria-live="polite" aria-label="Strategy conversation"></div><form id="conversation-form" method="post" action="/api/gold/drafts"><input type="hidden" name="action" value="research_message"><input type="hidden" name="id" value="'+esc(id)+'"><input type="hidden" name="revision" value="'+esc(revision)+'"><input type="hidden" name="requestId" value="'+randomUUID()+'"><label for="conversation-request" data-text>Your answer or question</label><textarea id="conversation-request" name="request" rows="3" maxlength="4000" required placeholder="Write or dictate your answer…"></textarea><div class="conversation-actions"><a href="/#library-builder" data-text>Add chart evidence</a><button type="submit" data-text>Send to research</button></div><p id="conversation-send-status" role="status"></p></form><noscript><p>Enable JavaScript to see automatic updates; form submission still saves your message.</p></noscript></section>';
}
