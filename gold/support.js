import {scopedAccount} from './account-dashboard.js';
const categories=new Set(['connect','agent','login','history','interface','other']);
const states=new Set(['in_review','needs_details','resolved']);
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function scrubReport(v,max=6000){
 if(typeof v!=='string'||!v.trim()||v.length>max)throw new RangeError('Invalid report text');
 return v.trim().replace(/\bBearer\s+[^\s,;]+/gi,'Bearer [redacted]').replace(/\b[A-Za-z0-9_-]{40,}\b/g,'[redacted long token]').replace(/\b(?:password|api[_ -]?key|credential|pairing[_ -]?code|connection[_ -]?code|secret|token)\s*[:=]\s*[^\s,;]+/gi,'[redacted credential]').replace(/\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b/g,'[redacted email]');
}
export async function supportAction(pool,subject,admin,body=null,summary=false){
 return scopedAccount(pool,subject,async db=>{
  await db.query("SELECT set_config('treasury.support_admin',$1,true)",[admin?'on':'off']);
  if(!body){
   const {rows:[count]}=await db.query("SELECT count(*)::int AS unread FROM treasury.support_ticket WHERE subject=$1 AND last_staff_at IS NOT NULL AND (seen_at IS NULL OR seen_at<last_staff_at)",[subject]);
   if(summary)return {unread:count?.unread??0};
   const {rows:tickets}=await db.query("SELECT id,category,title,status,created_at,updated_at,last_staff_at,seen_at,(subject=$1) AS own FROM treasury.support_ticket WHERE ($2::boolean OR subject=$1) ORDER BY updated_at DESC LIMIT 50",[subject,admin]);
   const {rows:messages}=await db.query("SELECT ticket_id,sender,content,created_at FROM treasury.support_message WHERE ticket_id=ANY($1::uuid[]) ORDER BY created_at ASC LIMIT 500",[tickets.map(t=>t.id)]);
   return {admin,unread:count?.unread??0,tickets:tickets.map(t=>({...t,messages:messages.filter(m=>m.ticket_id===t.id)}))};
  }
  if(body.action==='create'){
   if(!categories.has(body.category)||body.consent!==true)throw new RangeError('Choose a category and confirm sharing');
   const title=scrubReport(body.title,120),content=scrubReport(body.content);
   if(title.length<3)throw new RangeError('Enter a short title');
   await db.query("SELECT pg_advisory_xact_lock(hashtext($1))",['support:'+subject]);
   const {rows:[n]}=await db.query("SELECT count(*)::int n FROM treasury.support_ticket WHERE subject=$1 AND created_at>now()-interval '1 hour'",[subject]);if(n.n>=5)throw new RangeError('Report limit reached; add details to an existing ticket');
   const {rows:[t]}=await db.query("INSERT INTO treasury.support_ticket(subject,category,title) VALUES($1,$2,$3) RETURNING id",[subject,body.category,title]);
   await db.query("INSERT INTO treasury.support_message(ticket_id,sender,content) VALUES($1,'member',$2)",[t.id,content]);return {id:t.id};
  }
  if(!uuid.test(body.id??''))throw new RangeError('Invalid ticket');
  const {rows:[ticket]}=await db.query("SELECT subject,status FROM treasury.support_ticket WHERE id=$1 AND (subject=$2 OR $3::boolean) FOR UPDATE",[body.id,subject,admin]);
  if(!ticket)throw new RangeError('Ticket unavailable');
  if(body.action==='seen'){
   if(ticket.subject!==subject)throw new RangeError('Ticket unavailable');
   await db.query("UPDATE treasury.support_ticket SET seen_at=last_staff_at WHERE id=$1 AND subject=$2",[body.id,subject]);return {ok:true};
  }
  const content=scrubReport(body.content);
  if(body.action==='staff_reply'&&admin&&states.has(body.status)){
   await db.query("INSERT INTO treasury.support_message(ticket_id,sender,content) VALUES($1,'support',$2)",[body.id,content]);
   await db.query("UPDATE treasury.support_ticket SET status=$2,updated_at=now(),last_staff_at=now() WHERE id=$1",[body.id,body.status]);return {ok:true};
  }
  if(body.action==='reply'&&ticket.subject===subject&&body.consent===true){
   await db.query("INSERT INTO treasury.support_message(ticket_id,sender,content) VALUES($1,'member',$2)",[body.id,content]);
   await db.query("UPDATE treasury.support_ticket SET status='submitted',updated_at=now() WHERE id=$1",[body.id]);return {ok:true};
  }
  throw new RangeError('Action not permitted');
 });
}
export function renderSupportPage(admin=false){
 return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Treasury support</title><link rel="stylesheet" href="/treasury-account.css"><body class="account-page"><header><a href="/"><img src="/suez-logo.png" alt="Suez">Treasury</a><nav><a href="/treasury-guide.html" data-text>Install &amp; Use</a><a href="/api/workspace?account=1" data-text>Account</a><button data-lang="en">EN</button><button data-lang="aeb">تونسي</button></nav></header><main><div class="account-heading"><div><small data-text>TREASURY / SUPPORT</small><h1 data-text>Help & notifications</h1><p data-text>Report installation errors, request clarification, or read replies from the Treasury team.</p></div></div><section><h2 data-text>Report a problem</h2><p data-text>Describe what you tried and what happened. Copy only the relevant error lines. Never include passwords, pairing codes, API keys, account numbers, screenshots or personal information. Basic redaction is applied, but it cannot detect every secret. Reports are visible to authorized Treasury support administrators. Review is manual while the scheduled workers are paused.</p><form id="support-create"><label><span data-text>Category</span><select name="category"><option value="connect">Treasury Connect / MT5</option><option value="agent">OpenCode / Research Agent</option><option value="login">Login / identity</option><option value="history">Market data / history</option><option value="interface">Interface</option><option value="other">Other</option></select></label><label><span data-text>Short title</span><input name="title" required minlength="3" maxlength="120"></label><label><span data-text>Error and steps to reproduce</span><textarea name="content" required maxlength="6000" rows="7" placeholder="Windows version (optional), package version, step, expected result, actual error (redacted)"></textarea></label><label class="account-check"><input type="checkbox" name="consent" required><span data-text>I reviewed this text and agree to share it with Treasury support.</span></label><button type="submit" data-text>Send for review</button><p id="support-status" role="status"></p></form></section><section><h2 data-text>${admin?'Support inbox · administrator':'My reports & replies'}</h2><p data-text>Submitted means received; In review means a reviewer has started; Needs details means more information is requested; Resolved means the team recorded a resolution. It does not guarantee a fix on your computer.</p><div id="support-tickets" aria-live="polite"></div></section></main><script defer src="/treasury-text.js"></script><script defer src="/treasury-locale.js"></script><script defer src="/treasury-support.js"></script></body></html>`;
}
