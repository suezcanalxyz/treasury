import { workspaceSubjectForRequest, securityHeaders } from '../gold/auth.js';

import { studio } from '../gold/studio.js';

export default async function workspace(req, res) {
  securityHeaders(res);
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
<title>Treasury Gold · Suez Canal</title>
<style>
:root{color-scheme:dark;font-family:system-ui,sans-serif;background:#111312;color:#f4f1e9}
body{margin:0}main{max-width:66rem;margin:5vh auto;padding:2rem}
header{color:#d5b36e;letter-spacing:.12em}h1{font-size:clamp(2.5rem,8vw,5rem);margin:.45em 0}
p{line-height:1.6;color:#d0cdc3}a,button{display:inline-block;border:0;border-radius:.4rem;padding:.8rem 1.1rem;background:#d5b36e;color:#16140f;font:inherit;font-weight:650;text-decoration:none;cursor:pointer}
</style>
<main><nav><button type="button" data-lang="en">EN</button> <button type="button" data-lang="aeb" lang="aeb">تونسي</button></nav><header>SUEZ CANAL</header><h1>Treasury Gold</h1>
<p data-text>Invitation-only private workspace.</p>${message ? `<p role="alert" data-text>${message}</p>` : ''}<a href="/api/auth/login?remember=1" data-text>Remember this browser</a> <a href="/api/auth/login?remember=0" data-text>Temporary login</a><p data-text>Remembered sign-in applies to this browser and IP address. A new browser or IP address requires sign-in again. On a shared device, choose temporary login.</p>
<p><a href="/privacy.html" data-text>Data &amp; privacy</a></p></main><script defer src="/treasury-text.js"></script><script defer src="/treasury-locale.js"></script></html>`);
}
