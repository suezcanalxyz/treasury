import {mobileNav} from '../../gold/mobile-nav.js';
import {loadTeamAuthors} from '../../gold/team-authors.js';
import {workspaceSubjectForRequest,securityHeaders} from '../../gold/auth.js';
import {database} from '../../gold/store.js';
import {saveDraft,listDrafts,readDraft,archiveDraft,DraftConflict} from '../../gold/draft-store.js';
import {draftFromForm,renderDraftForm,renderDraftSummary} from '../../gold/draft-form.js';
import {readConversation,sendConversation,renderConversation} from '../../gold/strategy-conversation.js';
const origin='https://treasury.suezcanal.xyz';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const page=body=>`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Treasury / Strategies</title><link rel="manifest" href="/treasury.webmanifest"><link rel="apple-touch-icon" href="/treasury-icon-192.png"><link rel="stylesheet" href="/treasury-glossary.css"><link rel="stylesheet" href="/treasury-mobile-layout.css"><link rel="stylesheet" href="/treasury-next.css"><style>body{font:16px system-ui;background:#111719;color:#eee;max-width:850px;margin:auto;padding:24px}a{color:#e6c37c}label{display:grid;gap:6px;margin:14px 0}small{color:#bbb}input,textarea,select,button{font:inherit;padding:10px;background:#20282b;color:#eee;border:1px solid #677176;border-radius:5px;box-sizing:border-box;max-width:100%}fieldset{margin:16px 0;border:1px solid #677176}button{cursor:pointer}.draft-methods label{display:flex;align-items:center;gap:10px;min-height:40px}.draft-methods input{width:20px;height:20px;accent-color:#d9b969}@media(max-width:600px){body{padding:14px}select,button{min-height:44px}}article{border-bottom:1px solid #677176;padding:14px 0}.draft-prose{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.55}.draft-readable-section{margin:12px 0}.draft-parameter-scroll{overflow-x:auto}.draft-parameter-table{width:100%;border-collapse:collapse;font-size:.92rem}.draft-parameter-table th,.draft-parameter-table td{text-align:left;vertical-align:top;padding:10px;border-bottom:1px solid #677176}.draft-parameter-table td{overflow-wrap:anywhere}.draft-edit{margin:18px 0}.draft-edit summary{cursor:pointer;padding:12px;border:1px solid #677176;border-radius:5px}.conversation-card{margin:12px 0 20px;min-width:0}.conversation-card .next-heading{display:flex;flex-wrap:wrap;gap:8px}.conversation-card textarea{width:100%;resize:vertical;font-size:16px;box-sizing:border-box;min-height:88px}.conversation-actions{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.conversation-actions button{background:#e6c37c;color:#111719;font-weight:650;min-height:44px}.conversation-actions a{padding:10px 0}.conversation-turn{display:grid;gap:8px;padding:12px 0}.conversation-bubble{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.55;border-radius:12px;padding:12px;background:#263236;margin:0}.conversation-user{margin-left:10%;background:#334041}.conversation-agent{margin-right:5%;border-left:3px solid #e6c37c}.conversation-meta{font-size:.82rem;color:#c0c8c9}.conversation-strategy-title{font-size:clamp(1.25rem,5vw,2rem);overflow-wrap:anywhere}#conversation-messages{max-height:62dvh;overflow-y:auto;overscroll-behavior:contain}#conversation-status{font-size:.85rem;color:#e6c37c}#conversation-form{margin-top:12px}@media(max-width:600px){.conversation-actions button{flex:1}.conversation-card{padding:12px!important}#conversation-messages{max-height:54dvh}.conversation-bubble{padding:10px}.conversation-user{margin-left:6%}.draft-edit summary{min-height:44px;box-sizing:border-box}} </style><body class="next-strategies"><main><nav><button type="button" data-lang="en">EN</button> <button type="button" data-lang="aeb" lang="aeb">تونسي</button> · <a href="/#library-builder">Strategy Builder</a> ? <a href="/">Market</a> · <a href="/api/gold/drafts" data-text>Draft library</a> · <a href="/api/gold/drafts?new=1" data-text>New draft</a> · <a href="/privacy.html" data-text>Data &amp; privacy</a></nav>${body}</main>${mobileNav("library")}<script defer src="/treasury-multiselect.js"></script><script defer src="/treasury-text.js"></script><script defer src="/treasury-locale.js"></script><script defer src="/treasury-catalogue.js"></script><script src="/treasury-drafts.js" defer></script></html>`;
async function readForm(req){
 if(!String(req.headers['content-type']||'').toLowerCase().startsWith('application/x-www-form-urlencoded'))throw new RangeError('Form encoding');
 if(req.body!==undefined){const raw=typeof req.body==='string'?req.body:new URLSearchParams(Object.entries(req.body).flatMap(([k,v])=>Array.isArray(v)?v.map(x=>[k,x]):[[k,v]])).toString();if(Buffer.byteLength(raw)>512000)throw new RangeError('Form too large');return new URLSearchParams(raw);}
 const chunks=[];let size=0;for await(const chunk of req){const b=Buffer.from(chunk);size+=b.length;if(size>512000)throw new RangeError('Form too large');chunks.push(b);}return new URLSearchParams(Buffer.concat(chunks).toString());
}
export function makeDraftHandler({authenticate=workspaceSubjectForRequest,db=database}={}){
 return async function drafts(req,res){
 securityHeaders(res);res.setHeader('Cache-Control','private, no-store');res.setHeader('Content-Type','text/html; charset=utf-8');
 const actor=await authenticate(req);
 if(!actor){res.statusCode=403;return res.end(page('<h1 data-text>Access denied</h1>'));}
 if(!['GET','POST'].includes(req.method)){res.statusCode=405;res.setHeader('Allow','GET, POST');return res.end();}
 if(req.method==='POST'&&req.headers.origin!==origin){res.statusCode=403;return res.end(page('<h1 data-text>Access denied</h1>'));}
 try{
 const pool=db();
 if(req.method==='POST'){
 const form=await readForm(req);
 if(form.get('action')==='research_message'){
  const result=await sendConversation(pool,actor,{id:form.get('id'),revision:Number(form.get('revision')),requestId:form.get('requestId'),request:form.get('request')});
  if(!result){res.statusCode=404;return res.end(page('<h1>Draft not found</h1>'));}
  if(String(req.headers.accept||'').includes('application/json')){res.statusCode=200;res.setHeader('Content-Type','application/json; charset=utf-8');return res.end(JSON.stringify(result));}
  res.statusCode=303;res.setHeader('Location','/api/gold/drafts?id='+encodeURIComponent(form.get('id'))+'#strategy-conversation');return res.end();
 }
 if(form.get('action')==='archive'){
  await archiveDraft(pool,actor,form.get('id'),Number(form.get('revision')));
  res.statusCode=303;res.setHeader('Location','/api/gold/drafts');return res.end();
 }
 const saved=await saveDraft(pool,actor,{id:form.get('id')||null,revision:Number(form.get('revision')||0),draft:draftFromForm(form)});
 res.statusCode=303;res.setHeader('Location','/api/gold/drafts?id='+encodeURIComponent(saved.id));return res.end();
 }
 const query=new URL(req.url,origin).searchParams;
 if(query.get('thread')==='1'){
  const thread=await readConversation(pool,actor,query.get('id'));
  res.setHeader('Content-Type','application/json; charset=utf-8');
  if(!thread){res.statusCode=404;return res.end(JSON.stringify({error:'Draft not found'}));}
  return res.end(JSON.stringify(thread));
 }
 if(query.has('new'))return res.end(page(renderDraftForm()));
 if(query.has('id')){
 const record=await readDraft(pool,query.get('id'));
 if(!record){res.statusCode=404;return res.end(page('<h1 data-text>Draft not found</h1>'));}
 const head=record.revisions[0],own=record.owner===actor;
 if(query.get('format')==='json'){res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Content-Disposition','attachment; filename="strategy-'+record.id+'-r'+head.revision+'.json"');return res.end(JSON.stringify({schemaVersion:1,id:record.id,status:'DRAFTED',revision:head.revision,createdAt:head.created_at,payload:head.payload},null,2));}
 const author=await loadTeamAuthors(pool);
 return res.end(page('<p>'+esc(author(record.owner).name)+' · Saved in database · DRAFTED · Revision '+esc(head.revision)+' · <a href="/api/gold/drafts?id='+esc(record.id)+'&amp;format=json" download data-text>Download JSON</a></p>'+(own?'<h1 class="conversation-strategy-title">'+esc(head.payload.title)+'</h1>'+renderConversation(record.id,head.revision)+'<details class="draft-edit"><summary data-text>Read strategy playbook</summary>'+renderDraftSummary(head.payload)+'</details>':renderDraftSummary(head.payload))+(own?'<details class="draft-edit"><summary data-text>Edit strategy / continue interview</summary>'+renderDraftForm(head.payload,{id:record.id,revision:head.revision})+'</details>'+'<details><summary data-text>Manage</summary><form method="post" action="/api/gold/drafts"><input type="hidden" name="action" value="archive"><input type="hidden" name="id" value="'+esc(record.id)+'"><input type="hidden" name="revision" value="'+esc(head.revision)+'"><p>Removes this draft from the shared library.</p><button data-text>Archive draft</button></form></details>':'')+'<h2 data-text>Revision history</h2>'+record.revisions.map(r=>'<details><summary>Revision '+esc(r.revision)+' · '+esc(author(r.author_subject).name)+' · '+esc(r.created_at)+'</summary>'+renderDraftSummary(r.payload)+'</details>').join('')));
 }
 const author=await loadTeamAuthors(pool);
 const rows=await listDrafts(pool), selected=query.has('account')?query.getAll('account'):['all'];
 const owners=[...new Set([actor,...rows.map(row=>row.created_by)])];
 const options=[['all','All accounts'],...owners.map(subject=>[subject,author(subject).name])];
 const filter='<form method="get"><label><span data-text>Accounts</span><select name="account" multiple>'+options.map(([key,name])=>'<option value="'+esc(key)+'"'+(selected.includes(key)?' selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label><button data-text>Filter</button></form>';
 const visible=rows.filter(r=>selected.includes('all')||selected.includes(r.created_by));
 const cards=visible.map(r=>'<article class="next-card"><div class="next-card-meta"><span>'+esc(author(r.created_by).name)+'</span><span data-text>Research draft</span></div><h2><a href="/api/gold/drafts?id='+encodeURIComponent(r.id)+'">'+esc(r.payload.title)+'</a></h2><p>'+esc(String(r.payload.idea||'').slice(0,240))+'</p><div class="next-metrics"><div><small data-text>Risk per trade</small><strong class="next-gold">'+esc(r.payload.riskPct??'?')+(r.payload.riskPct==null?'':'%')+'</strong></div><div><small data-text>Revision</small><strong class="next-blue">'+esc(r.current_revision)+'</strong></div><div><small data-text>Execution</small><strong class="next-muted" data-text>Research</strong></div></div><a class="next-open" href="/api/gold/drafts?id='+encodeURIComponent(r.id)+'" data-text>Open strategy</a></article>').join('');
 return res.end(page('<header class="next-heading"><div><small data-text>SHARED WORKSPACE</small><h1 data-text>Strategy library</h1><p data-text>Explore research drafts from every authorized member. Drafts cannot place orders.</p></div><a class="next-cta" href="/api/gold/drafts?new=1" data-text>+ New strategy</a></header><div class="next-metrics next-overview"><div><small data-text>Shared drafts</small><strong class="next-blue">'+rows.length+'</strong></div><div><small data-text>My drafts</small><strong class="next-gold">'+rows.filter(r=>r.created_by===actor).length+'</strong></div><div><small data-text>Visible drafts</small><strong>'+visible.length+'</strong></div></div><nav class="next-filter"><a href="/api/gold/drafts?account=all" data-text>All accounts</a><a href="/api/gold/drafts?account='+encodeURIComponent(actor)+'" data-text>My strategies</a><a href="/#library-builder" data-text>Strategy Builder</a></nav><details><summary data-text>Filter by author</summary>'+filter+'</details><section class="next-grid" aria-label="Shared strategy drafts">'+(cards||'<p data-text>No drafts for these accounts.</p>')+'</section>'));

 }catch(e){res.statusCode=e instanceof DraftConflict?409:e instanceof RangeError?400:503;return res.end(page('<h1>'+ (res.statusCode===409?'Draft changed. Return to the library and compare revisions before saving.':res.statusCode===400?'Invalid form or parameters.':'Draft archive unavailable.')+'</h1><p data-text>Your browser may retain the submitted values when you go back.</p>'));}
 };
}
export default makeDraftHandler();
