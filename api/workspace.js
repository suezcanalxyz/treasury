import { workspaceSubjectForRequest, securityHeaders } from '../gold/auth.js';

import { studio } from '../gold/studio.js';
import {database} from '../gold/store.js';
import {adminSubjectForRequest} from '../gold/auth.js';
import {accountOverview,renderAccountDashboard,saveAppearance,getAvatar} from '../gold/account-dashboard.js';
import {researchSnapshot,exportVerifiedHistory} from '../gold/local-research-snapshot.js';
import {browserAgent,nodeAgent} from '../gold/local-agent.js';
import {supportAction,renderSupportPage} from '../gold/support.js';
import {setupChecklist} from '../gold/setup-checklist.js';

export default async function workspace(req, res) {
  securityHeaders(res);
  const accountQuery=new URL(req.url,'https://treasury.suezcanal.xyz').searchParams;
  if(accountQuery.has('setup_checklist')){
    res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','private, no-store');
    if(req.method!=='GET'){res.statusCode=405;return res.end(JSON.stringify({ok:false}));}
    const subject=await workspaceSubjectForRequest(req,res);
    if(!subject){res.statusCode=401;return res.end(JSON.stringify({ok:false}));}
    try{return res.end(JSON.stringify(await setupChecklist(database(),subject)));}catch{res.statusCode=503;return res.end(JSON.stringify({ok:false}));}
  }
  if(accountQuery.has('account_metrics')){
    const subject=await workspaceSubjectForRequest(req,res);
    res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','private, no-store');
    if(req.method!=='GET'||!subject){res.statusCode=subject?405:401;return res.end(JSON.stringify({ok:false}));}
    try{const data=await accountOverview(database(),subject,Boolean(adminSubjectForRequest(req)));const s=data.arena&&!data.arena.stoppedAt?data.arena:data.classic?.running?data.classic:null;return res.end(JSON.stringify({ok:true,metrics:{'Connected wallets':data.wallets.filter(w=>w.state==='connected').length,'Active demo':s?'Running':'Offline','My ideas':data.counts.ideas??0,'My drafts':data.counts.drafts??0,'My revisions':data.counts.revisions??0,'Queued ideas':data.counts.queued??0},asOf:new Date().toISOString()}));}catch{res.statusCode=503;return res.end(JSON.stringify({ok:false}));}
  }
  if(accountQuery.has('support_page')||accountQuery.has('support')){
    const subject=await workspaceSubjectForRequest(req,res);
    const reply=(status,value)=>{res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');return res.end(JSON.stringify(value));};
    if(!subject){if(accountQuery.has('support_page')){res.statusCode=303;res.setHeader('Location','/');return res.end();}return reply(401,{error:'Sign in to Treasury first'});}
    const admin=Boolean(adminSubjectForRequest(req));
    if(accountQuery.has('support_page')){if(req.method!=='GET')return reply(405,{error:'Method not allowed'});res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(renderSupportPage(admin));}
    if(!['GET','POST'].includes(req.method))return reply(405,{error:'Method not allowed'});
    try{
      let body=null;
      if(req.method==='POST'){
        if(req.headers.origin!=='https://treasury.suezcanal.xyz'||!String(req.headers['content-type']||'').startsWith('application/json'))return reply(403,{error:'Invalid origin or content type'});
        body=req.body;
        if(body===undefined){let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>32000)throw new RangeError('Report too large');}body=JSON.parse(raw);}
        if(typeof body==='string'){if(Buffer.byteLength(body)>32000)throw new RangeError('Report too large');body=JSON.parse(body);}
        if(!body||typeof body!=='object'||Array.isArray(body)||Buffer.byteLength(JSON.stringify(body))>32000)throw new RangeError('Invalid report');
      }
      return reply(200,await supportAction(database(),subject,admin,body,accountQuery.get('support')==='summary'));
    }catch(e){return reply(e instanceof RangeError||e instanceof SyntaxError?400:503,{error:e instanceof RangeError?e.message:'Support temporarily unavailable'});}
  }
  if(accountQuery.has('research_console')||accountQuery.has('research_node')){
    const node=accountQuery.has('research_node');
    const reply=(status,value)=>{res.statusCode=status;res.setHeader('Cache-Control','private, no-store');res.setHeader('Content-Type','application/json; charset=utf-8');return res.end(JSON.stringify(value));};
    if(!['GET','POST'].includes(req.method)||node&&req.method!=='POST')return reply(405,{error:'Method not allowed'});
    if(!node&&req.method==='POST'&&req.headers.origin!=='https://treasury.suezcanal.xyz')return reply(403,{error:'Invalid origin'});
    const subject=node?null:await workspaceSubjectForRequest(req,res);if(!node&&!subject)return reply(401,{error:'Unauthorized'});
    try{
      let body=null;
      if(req.method==='POST'){
        if(!String(req.headers['content-type']||'').startsWith('application/json'))return reply(415,{error:'JSON required'});
        body=req.body;
        if(body===undefined){let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>80000)throw new RangeError('Request too large');}body=JSON.parse(raw);}
        if(typeof body==='string'){if(Buffer.byteLength(body)>80000)throw new RangeError('Request too large');body=JSON.parse(body);}
        if(!body||typeof body!=='object'||Array.isArray(body)||Buffer.byteLength(JSON.stringify(body))>80000)throw new RangeError('Invalid request');
      }
      const result=node?await nodeAgent(database(),String(req.headers.authorization||'').replace(/^Bearer /,''),body):await browserAgent(database(),subject,body);
      return reply(result?200:401,result??{error:'Connection expired or revoked'});
    }catch(e){return reply(e instanceof RangeError||e instanceof SyntaxError?400:503,{error:e instanceof RangeError?e.message:'Research console temporarily unavailable'});}
  }
  if(accountQuery.has('verified_history')){
    if(req.method!=='GET'){res.statusCode=405;return res.end();}
    const subject=await workspaceSubjectForRequest(req,res);if(!subject){res.statusCode=401;return res.end('Unauthorized');}
    try{const result=await exportVerifiedHistory(database(),subject);res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Content-Disposition','attachment; filename="treasury-verified-history.json"');res.setHeader('Cache-Control','private, no-store');return res.end(JSON.stringify(result));}catch{res.statusCode=503;return res.end('Verified history temporarily unavailable');}
  }
  if(accountQuery.has('research_snapshot')){
    if(req.method!=='GET'){res.statusCode=405;return res.end();}
    const subject=await workspaceSubjectForRequest(req,res);if(!subject){res.statusCode=401;return res.end('Unauthorized');}
    try{const result=await researchSnapshot(database(),subject);res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Content-Disposition','attachment; filename="treasury-research-snapshot.json"');res.setHeader('Cache-Control','private, no-store');return res.end(JSON.stringify(result,null,2));}catch{res.statusCode=503;return res.end('Research snapshot temporarily unavailable');}
  }
  if(accountQuery.has('account')||accountQuery.has('avatar')){
    const subject=await workspaceSubjectForRequest(req,res);
    if(!subject){res.statusCode=401;return res.end('Unauthorized');}
    const admin=Boolean(adminSubjectForRequest(req));
    try{
      if(req.method==='GET'&&accountQuery.has('avatar')){
        const image=await getAvatar(database(),subject);
        if(!image){res.statusCode=302;res.setHeader('Location',admin?'/suez-logo.png':'/treasury-avatar.svg');return res.end();}
        res.setHeader('Content-Type','image/jpeg');res.setHeader('Cache-Control','private, no-store');return res.end(image);
      }
      if(req.method==='GET'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(renderAccountDashboard(await accountOverview(database(),subject,admin)));}
      if(req.method!=='POST'||accountQuery.has('avatar')){res.statusCode=405;return res.end();}
      if(req.headers.origin!=='https://treasury.suezcanal.xyz'||!String(req.headers['content-type']||'').startsWith('application/json')){res.statusCode=403;return res.end();}
      let input=req.body;
      if(input===undefined){let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>190000)throw new RangeError('Profile too large');}input=raw;}
      if(typeof input==='string'){if(Buffer.byteLength(input)>190000)throw new RangeError('Profile too large');input=JSON.parse(input);}
      await saveAppearance(database(),subject,input);res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({ok:true}));
    }catch(e){res.statusCode=e instanceof RangeError||e instanceof SyntaxError?400:503;res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({ok:false,error:res.statusCode===400?'Invalid profile or logo':'Account temporarily unavailable'}));}
  }
  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET');
    return res.end();
  }
  const admin = await workspaceSubjectForRequest(req,res);
  const query = new URL(req.url, 'https://treasury.suezcanal.xyz').searchParams;
  const status = query.get('auth');
  const message = status === 'denied' ? 'This account is not authorized for Treasury.'
    : status === 'retry' ? 'Login expired or incomplete. Try again.' : '';
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  if (admin) { res.end(await studio(query,req)); return; }
  res.end(`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="manifest" href="/treasury.webmanifest"><link rel="apple-touch-icon" href="/treasury-icon-192.png"><script defer src="/treasury-mobile-install.js"></script><title>Treasury Gold · Suez Canal</title>
<style>
:root{color-scheme:dark;font-family:system-ui,sans-serif;background:#111312;color:#f4f1e9}
body{margin:0}main{max-width:66rem;margin:5vh auto;padding:2rem}
header{color:#d5b36e;letter-spacing:.12em}h1{font-size:clamp(2rem,7vw,3rem);margin:.45em 0}main{max-width:27rem;margin:12vh auto}.transient-login{background:transparent;color:#d5b36e}
p{line-height:1.6;color:#d0cdc3}a,button{display:inline-block;border:0;border-radius:.4rem;padding:.8rem 1.1rem;background:#d5b36e;color:#16140f;font:inherit;font-weight:650;text-decoration:none;cursor:pointer}
</style>
<main><nav><button type="button" data-lang="en">EN</button> <button type="button" data-lang="aeb" lang="aeb">تونسي</button></nav><header>SUEZ CANAL</header><h1>Treasury Gold</h1>
<p data-text>Invitation-only private workspace.</p>${message ? `<p role="alert" data-text>${message}</p>` : ''}<a href="/api/auth/login?remember=1" data-text>Sign in with Suez Identity</a> <a class="transient-login" href="/api/auth/login?remember=0" data-text>Use a shared computer</a><p data-text>Remembered sign-in applies to this browser and IP address. A new browser or IP address requires sign-in again. On a shared device, choose temporary login.</p>
<p><a href="/mobile.html" data-text>Install mobile app &amp; offline tools</a></p><p><a href="/privacy.html" data-text>Data &amp; privacy</a></p></main><script defer src="/treasury-text.js"></script><script defer src="/treasury-locale.js"></script></html>`);
}
