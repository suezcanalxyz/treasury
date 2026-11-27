import {loadWallets} from './wallet-view.js';
import {renderConnectionPanel} from './connection-panel.js';
import {loadSession} from './session-view.js';
import {loadTeamAuthors} from './team-authors.js';
import {presentArena,scopeArena} from './lab/arena-store.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=v=>v==null?'—':esc(new Date(v).toLocaleString('en-GB',{timeZone:'UTC'}))+' UTC';
export const accountImage='/api/workspace?avatar=1';
export function validateAppearance(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['nickname','avatar','reset'].includes(k)))throw new RangeError('Invalid profile');
 const nickname=String(input.nickname??'').trim();
 if(!/^[a-zA-Z0-9_][a-zA-Z0-9_-]{2,31}$/.test(nickname))throw new RangeError('Use 3–32 letters, numbers, underscore or hyphen');
 if(input.reset!==undefined&&typeof input.reset!=='boolean')throw new RangeError('Invalid reset');
 if(input.reset&&input.avatar!=null)throw new RangeError('Choose upload or reset');
 let avatar;
 if(input.reset)avatar=null;
 else if(input.avatar!=null){
  if(typeof input.avatar!=='string'||input.avatar.length>174764||!/^[A-Za-z0-9+/]+={0,2}$/.test(input.avatar))throw new RangeError('Invalid avatar');
  avatar=Buffer.from(input.avatar,'base64');
  if(avatar.length<4||avatar.length>131072||avatar.toString('base64')!==input.avatar||avatar[0]!==255||avatar[1]!==216||avatar.at(-2)!==255||avatar.at(-1)!==217)throw new RangeError('JPEG avatar required');
 }
 return {nickname,avatar};
}
export async function scopedAccount(pool,subject,fn){
 const db=await pool.connect();try{await db.query('BEGIN');await scopeArena(db,subject);const result=await fn(db);await db.query('COMMIT');return result;}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();}
}
export async function saveAppearance(pool,subject,input){
 const p=validateAppearance(input);
 return scopedAccount(pool,subject,async db=>{
  await db.query('INSERT INTO treasury.treasury_user_profile(author_subject,nickname) VALUES($1,$2) ON CONFLICT(author_subject) DO UPDATE SET nickname=excluded.nickname,updated_at=now()',[subject,p.nickname]);
  if(p.avatar!==undefined)await db.query('INSERT INTO treasury.account_appearance(subject,avatar) VALUES($1,$2) ON CONFLICT(subject) DO UPDATE SET avatar=excluded.avatar,updated_at=now()',[subject,p.avatar]);
 });
}
export async function getAvatar(pool,subject){return scopedAccount(pool,subject,async db=>(await db.query('SELECT avatar FROM treasury.account_appearance WHERE subject=$1',[subject])).rows[0]?.avatar??null);}
export async function accountOverview(pool,subject,admin){
 return scopedAccount(pool,subject,async db=>{
  const author=await loadTeamAuthors(db);
  const {rows:[profile]}=await db.query('SELECT nickname FROM treasury.treasury_user_profile WHERE author_subject=$1',[subject]);
  const wallets=await loadWallets(db,subject),classic=await loadSession(db,subject);
  const {rows:[arena]}=await db.query('SELECT * FROM treasury.gold_arena WHERE author_subject=$1 ORDER BY (stopped_at IS NULL) DESC,started_at DESC LIMIT 1',[subject]);
  const {rows:devices}=await db.query('SELECT paired_at,last_seen_at FROM treasury.treasury_mt5_device WHERE author_subject=$1 AND revoked_at IS NULL AND paired_at IS NOT NULL ORDER BY last_seen_at DESC NULLS LAST LIMIT 20',[subject]);
  const {rows:[counts]}=await db.query(`SELECT
   (SELECT count(*) FROM treasury.strategy_observation WHERE author_subject=$1 AND archived_at IS NULL)::int AS ideas,
   (SELECT count(*) FROM treasury.strategy_draft WHERE created_by=$1 AND archived_at IS NULL)::int AS drafts,
   (SELECT count(*) FROM treasury.strategy_library_revision WHERE author_subject=$1)::int AS revisions,
   (SELECT count(*) FROM treasury.research_processing p JOIN treasury.strategy_observation o ON p.source_kind='observation' AND p.source_id=o.id WHERE o.author_subject=$1 AND o.archived_at IS NULL AND p.state IN ('queued','processing'))::int AS queued`,[subject]);
  const display=profile?.nickname??author(subject).name;const nickname=/^[a-zA-Z0-9_][a-zA-Z0-9_-]{2,31}$/.test(display)?display:'Member';
  return {nickname,admin,wallets,classic:classic?.running?{capital:classic.capital,pnl:classic.pnl,running:true}:null,arena:arena?presentArena(arena):null,devices,counts};
 });
}
export function renderAccountDashboard(data){
 const {nickname,admin,wallets=[],classic,arena,devices=[],counts={}}=data;
 const session=arena&&!arena.stoppedAt?arena:classic?.running?classic:null;
 const walletRows=wallets.map(w=>`<tr><td>${esc(w.environment)}</td><td>${esc(w.broker_server)} · ••••${esc(w.account_suffix)}</td><td>${esc(w.state??w.status)}</td><td>${w.feed_ready?'Fresh XAUUSD':'Waiting for feed'}</td></tr>`).join('');
 return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Account · Treasury</title><link rel="stylesheet" href="/treasury-account.css"><body class="account-page"><header><a href="/"><img src="/suez-logo.png" alt="Suez"> <span>Treasury</span></a><nav><a href="/" data-text>Back to Treasury</a><a href="/treasury-guide.html" data-text>Install &amp; Use</a><a href="/api/workspace?support_page=1" data-text>Help & notifications</a><button data-lang="en">EN</button><button data-lang="aeb">تونسي</button><form method="post" action="/api/auth/logout"><button data-text>Log out</button></form></nav></header><main>
 <div class="account-heading"><img class="account-avatar-large" id="profile-avatar" src="${accountImage}" alt="Account logo"><div><small data-text>PERSONAL WORKSPACE</small><h1>${esc(nickname)}</h1><p data-text>${admin?'Workspace administrator':'Authorized workspace member'}</p></div></div>
 <section><h2 data-text>Overview</h2><div class="account-kpis" id="account-live-kpis">${[['Connected wallets',wallets.filter(w=>w.state==='connected').length],['Active demo',session?'Running':'Not running'],['My ideas',counts.ideas??0],['My drafts',counts.drafts??0],['My revisions',counts.revisions??0],['Queued ideas',counts.queued??0]].map(([label,v])=>`<article><small data-text>${label}</small><strong data-account-kpi="${esc(label)}">${esc(v)}</strong></article>`).join('')}</div><small id="account-live-status" role="status" data-text>Refreshing account data</small><p data-text>Wallets and active sessions belong to your account. Shared research and closed paper results remain attributable to their authors.</p></section>
 <div class="account-grid"><section><h2 data-text>Profile & appearance</h2><form id="account-profile"><label><span data-text>Display nickname</span><input name="nickname" required maxlength="32" pattern="[a-zA-Z0-9_][a-zA-Z0-9_-]{2,31}" value="${esc(nickname)}"></label><label><span data-text>Account logo</span><input id="account-logo-file" type="file" accept="image/png,image/jpeg,image/webp"></label><label class="account-check"><input id="account-logo-reset" type="checkbox"><span data-text>Restore default logo</span></label><p data-text>Images are resized locally and stored privately for your account.</p><button type="submit" data-text>Save profile</button><p id="account-profile-status" role="status"></p></form></section>
 <section><h2 data-text>Security & identity</h2><p data-text>Sign-in uses Suez Identity. Logging out revokes the current Treasury browser session. It does not stop your demo or revoke a paired connector.</p><p data-text>Broker passwords stay in MetaTrader 5. Live execution is disabled.</p><form method="post" action="/api/auth/logout"><button data-text>Log out</button></form><p><a href="/privacy.html" data-text>Data & privacy</a></p>${admin?'<p><a href="/#mt5-connect" data-text>Manage workspace access</a></p>':''}</section></div>
 <section><h2 data-text>My wallets & devices</h2><p data-text>Only your own broker connections appear here. Open Treasury to connect or revoke a device.</p><div class="account-table"><table><thead><tr><th data-text>Environment</th><th data-text>Broker account</th><th data-text>Status</th><th data-text>Feed</th></tr></thead><tbody>${walletRows||'<tr><td colspan="4" data-text>No wallets paired</td></tr>'}</tbody></table></div><p data-text>Paired devices</p><div class="account-table"><table><thead><tr><th data-text>Paired at</th><th data-text>Last seen</th></tr></thead><tbody>${devices.map(d=>`<tr><td>${fmt(d.paired_at)}</td><td>${fmt(d.last_seen_at)}</td></tr>`).join('')||'<tr><td colspan="2" data-text>No paired devices</td></tr>'}</tbody></table></div><a href="/" data-text>Open wallet controls</a></section>
 <section><h2 data-text>Research activity</h2><p data-text>Scheduled research workers paused · manual review available</p><p data-text>Ideas are queued for shared analysis. Demo approval requires validation and an independent review.</p><a href="/" data-text>Open Strategy Builder and Control Center</a></section>
 <section id="packages"><h2 data-text>Packages &amp; local research</h2>${renderConnectionPanel()}<p data-text>Two independent modules. The research agent never controls the market connector or broker orders.</p><div class="account-table"><table><thead><tr><th data-text>Package</th><th data-text>Purpose</th><th data-text>Status</th><th data-text>Shortcuts</th></tr></thead><tbody><tr><td>Treasury Connect</td><td data-text>MT5 data and wallet sync</td><td data-text>Core connector</td><td><a href="/#mt5-connect" data-text>Open setup</a></td></tr><tr><td>Treasury Research Agent</td><td data-text>OpenCode · optional local analysis</td><td data-text>Adaptive setup · research console</td><td><a href="treasury://setup" data-text>Open Treasury Setup</a> · <a href="/treasury-guide.html#agent" data-text>Setup guide</a></td></tr></tbody></table></div><p id="agent-command-status" role="status"></p><p><a href="/api/workspace?support_page=1&amp;category=agent" data-text>Cannot install? Report a problem</a></p><p><a href="#research-console" data-text>Open research console</a></p><p data-text>Export your own current market and demo summary plus your recent ideas. Review the file before giving it to any AI model. The agent uses a temporary research credential; it can submit private analysis results but cannot write strategies, wallet data or orders.</p><a class="account-action" href="/api/workspace?research_snapshot=1" data-text>Download research snapshot</a> · <a href="/api/workspace?verified_history=1" data-text>Download verified history</a><p><a href="/treasury-guide.html#agent" data-text>Installation and test instructions</a> · <a href="/treasury-guide.html#checklist" data-text>Interactive checklist</a></p></section>
 <section id="research-console"><h2 data-text>Research console</h2><p data-text>Install one recommended local model. Generate a temporary connection code, paste it into the running terminal, then send a question here. Only your current market, paper session and personal ideas are supplied. No shell commands or broker orders.</p><div class="account-table"><p data-text>Windows x64. Setup checks the machine, installs missing OpenCode and Ollama after confirmation, then recommends and downloads one local model. GPU optional. No external providers.</p><table id="agent-model-table"><thead><tr><th data-text>Profile</th><th data-text>Model</th><th data-text>Download GB</th><th data-text>Suggested RAM GB</th><th data-text>Free disk GB</th></tr></thead><tbody></tbody></table></div><p id="node-status" role="status" data-text>Checking connection</p><div class="agent-actions"><button type="button" id="node-pair" data-text>Generate connection code</button><button type="button" id="node-disconnect" data-text>Disconnect agent</button></div><p id="node-code" hidden><span data-text>Paste this temporary code into the local terminal</span>: <code id="node-code-value"></code> <button id="node-copy" type="button" data-text>Copy code</button></p><form id="node-question"><label><span data-text>Ask your local research agent</span><textarea maxlength="2000" required placeholder="Which strategies are losing money in my current paper session?"></textarea></label><button type="submit" data-text>Send question</button></form><p id="node-message" role="status"></p><div id="node-transcript" aria-live="polite"></div><p data-text>Responses are unverified research, not orders or strategy approval. The connection expires after two hours. Closing the terminal stops polling; disconnect revokes access.</p></section>
 </main><script defer src="/treasury-text.js"></script><script defer src="/treasury-locale.js"></script><script defer src="/treasury-catalogue.js"></script><script defer src="/treasury-table-tools.js"></script><script defer src="/treasury-setup.js"></script><script defer src="/treasury-account.js"></script><script defer src="/treasury-research-console.js"></script></body></html>`;
}
