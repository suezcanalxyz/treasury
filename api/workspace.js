import { currentAdmin, securityHeaders } from '../gold/auth.js';

export default function workspace(req, res) {
  securityHeaders(res);
  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET');
    return res.end();
  }
  const admin = currentAdmin(req);
  const status = new URL(req.url, 'https://treasury.suezcanal.xyz').searchParams.get('auth');
  const message = status === 'denied' ? 'Questo account non ha accesso a Treasury.'
    : status === 'retry' ? 'Accesso scaduto o non completato. Riprova.' : '';
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(`<!doctype html>
<html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Treasury Gold · Suez Canal</title>
<style>
:root{color-scheme:dark;font-family:system-ui,sans-serif;background:#111312;color:#f4f1e9}
body{margin:0}main{max-width:40rem;margin:12vh auto;padding:2rem}
header{color:#d5b36e;letter-spacing:.12em}h1{font-size:clamp(2.5rem,8vw,5rem);margin:.45em 0}
p{line-height:1.6;color:#d0cdc3}a,button{display:inline-block;border:0;border-radius:.4rem;padding:.8rem 1.1rem;background:#d5b36e;color:#16140f;font:inherit;font-weight:650;text-decoration:none;cursor:pointer}
</style>
<main><header>SUEZ CANAL</header><h1>Treasury Gold</h1>
${admin ? '<p>Workspace amministrativo · XAU/USD</p><p>Connessione MetaTrader in preparazione.</p><form method="post" action="/api/auth/logout"><button>Esci da Treasury</button></form>'
: `<p>Workspace privato su invito.</p>${message ? `<p role="alert">${message}</p>` : ''}<a href="/api/auth/login">Accedi via Suez Canal</a>`}
</main></html>`);
}
