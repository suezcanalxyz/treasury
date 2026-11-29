import {rememberedClient,matchesRememberedClient} from './remembered-client.js';
import {SESSION_IDLE,RENEW_WINDOW,createRememberedSession,verifyRememberedSession,renewRememberedSession,revokeRememberedSession} from './browser-session.js';
import {enrollInvitedMember} from './team-membership.js';
import {database} from './store.js';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import * as oidc from 'openid-client';

const transaction = '__Host-treasury-oidc';
const session = '__Host-treasury-session';
const issuer = 'https://sqnoevmxqwbtovvuzdxf.supabase.co/auth/v1';
const origin = 'https://treasury.suezcanal.xyz';
const redirectUri = origin + '/api/auth/callback';
let discovery;
const validatedAdminRequests=new WeakSet();

function settings() {
  const { TREASURY_OIDC_CLIENT_ID: clientId, TREASURY_OIDC_CLIENT_SECRET: clientSecret,
    TREASURY_SESSION_KEY: secret, TREASURY_ADMIN_SUBJECT: adminSubject } = process.env;
  if (!clientId || !clientSecret || !adminSubject || !/^[a-f0-9]{64}$/i.test(secret || '')) {
    throw new Error('Treasury authentication is not configured');
  }
  return { clientId, clientSecret, key: Buffer.from(secret, 'hex'), adminSubject };
}

function provider({ clientId, clientSecret }) {
  // Supabase reads the decoded Basic username as a UUID without form decoding.
  const authenticate = (_server, _client, _body, headers) => {
    const credentials = Buffer.from(clientId + ':' + clientSecret).toString('base64');
    headers.set('Authorization', 'Basic ' + credentials);
  };
  discovery ??= oidc.discovery(new URL(issuer), clientId, undefined, authenticate, {
    execute: [oidc.enableNonRepudiationChecks],
  }).catch(error => {
    discovery = undefined;
    throw error;
  });
  return discovery;
}

function cookie(name, value, seconds) {
  return `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${seconds}`;
}

function seal(name, value, key, seconds) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(name));
  const payload = JSON.stringify({ ...value, expires: Date.now() + seconds * 1000 });
  const encrypted = Buffer.concat([cipher.update(payload), cipher.final()]);
  return cookie(name, Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url'), seconds);
}

function unseal(req, name, key) {
  try {
    const raw = (req.headers.cookie || '').split(';').map(part => part.trim())
      .find(part => part.startsWith(name + '='));
    if (!raw || raw.length > 4096) return null;
    const bytes = Buffer.from(raw.slice(name.length + 1), 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
    decipher.setAAD(Buffer.from(name));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const payload = JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]));
    return payload.expires > Date.now() ? payload : null;
  } catch {
    return null;
  }
}

export function isTreasuryAdmin(claims, adminSubject) {
  return Boolean(adminSubject && claims?.sub === adminSubject
    && claims.email_verified === true && claims.email?.toLowerCase() === 'republic@suezcanal.xyz');
}

export function adminSubjectForRequest(req) {
  try {
    const { key, adminSubject } = settings();
    const payload=unseal(req,session,key);
    return payload?.subject===adminSubject&&validatedAdminRequests.has(req)?adminSubject:null;
  } catch {
    return false;
  }
}

export async function hasWorkspaceMembership(db,subject){
 if(typeof subject!=='string'||!subject||subject.length>200)return false;
 const {rows:[row]}=await db.query('SELECT enabled FROM treasury.workspace_member WHERE subject=$1 AND enabled=true',[subject]);
 return row?.enabled===true;
}

export async function workspaceSubjectForRequest(req,res){
 try{
  const {key,adminSubject}=settings();
  const payload=unseal(req,session,key),subject=payload?.subject;
  if(!subject)return null;
  const db=database();
  if(subject!==adminSubject&&!await hasWorkspaceMembership(db,subject))return null;
  if(!payload.token)return null;
  {
    if(payload.remembered&&!matchesRememberedClient(req,key,payload.client))return null;
    let stored=await verifyRememberedSession(db,subject,payload.token);
    if(!stored)return null;
    if(res&&payload.remembered){
      if(new Date(stored.expires_at).getTime()-Date.now()<RENEW_WINDOW*1000&&new Date(stored.expires_at)<new Date(stored.absolute_expires_at)){
        const renewed=await renewRememberedSession(db,subject,payload.token);
        if(renewed)stored={...stored,...renewed};
      }
      const expiry=new Date(stored.expires_at).getTime();
      if(expiry-payload.expires>60000){const seconds=Math.floor((expiry-Date.now())/1000);if(seconds>0)res.setHeader('Set-Cookie',seal(session,{subject,remembered:true,token:payload.token,client:payload.client},key,seconds));}
    }
    if(subject===adminSubject)validatedAdminRequests.add(req);
  }
  return subject;
 }catch{return null;}
}

export function securityHeaders(res) {
  res.setHeader('Cache-Control', 'no-store');
  // Preserve Origin on same-origin browser form POSTs; never send referrers cross-origin.
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; manifest-src 'self'; worker-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
}

export function begin(req, res) {
  return handle(req, res, 'GET', async () => {
    const config = settings();
    const verifier = oidc.randomPKCECodeVerifier();
    const state = oidc.randomState();
    const nonce = oidc.randomNonce();
    const authorization = oidc.buildAuthorizationUrl(await provider(config), {
      redirect_uri: redirectUri, scope: 'openid email',
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      code_challenge_method: 'S256', state, nonce,
    });
    res.setHeader('Set-Cookie', seal(transaction, { verifier, state, nonce, remember:new URL(req.url,origin).searchParams.get('remember')!=='0' }, config.key, 600));
    redirect(res, authorization.href);
  });
}

export function callback(req, res) {
  return handle(req, res, 'GET', async () => {
    const config = settings();
    const pending = unseal(req, transaction, config.key);
    const clearTransaction = cookie(transaction, '', 0);
    res.setHeader('Set-Cookie', clearTransaction);
    if (!pending) return redirect(res, '/?auth=retry');

    const current = new URL(redirectUri);
    current.search = new URL(req.url, origin).search;
    let claims;
    try {
      const tokens = await oidc.authorizationCodeGrant(await provider(config), current, {
        pkceCodeVerifier: pending.verifier, expectedState: pending.state, expectedNonce: pending.nonce,
      });
      claims = tokens.claims();
    } catch {
      return redirect(res, '/?auth=retry');
    }
    if (!isTreasuryAdmin(claims, config.adminSubject) && !(claims?.email_verified===true && claims.sub!==config.adminSubject && (await hasWorkspaceMembership(database(),claims.sub)||await enrollInvitedMember(database(),claims)))) return redirect(res, '/?auth=denied');
    // Both administrators and verified, authorized members use the same browser-session policy.
    const remembered=pending.remember===true;
    const client=remembered?rememberedClient(req,config.key):null;
    const persistent=!!client;
    const token=await createRememberedSession(database(),claims.sub,persistent);
    res.setHeader('Set-Cookie', [clearTransaction,seal(session,{subject:claims.sub,remembered:persistent,token,...(persistent?{client}:{})},config.key,persistent?SESSION_IDLE:1800)]);
    redirect(res, '/');
  });
}

export function logout(req, res) {
  return handle(req, res, 'POST', async () => {
    if (req.headers.origin !== origin) {
      res.statusCode = 403;
      return res.end('Richiesta non autorizzata.');
    }
    res.setHeader('Set-Cookie', [cookie(session, '', 0), cookie(transaction, '', 0)]);
    const payload=unseal(req,session,settings().key);
    if(payload?.token)await revokeRememberedSession(database(),payload.subject,payload.token);
    redirect(res, '/');
  });
}

function redirect(res, location) {
  res.statusCode = 303;
  res.setHeader('Location', location);
  res.end();
}

async function handle(req, res, method, action) {
  securityHeaders(res);
  if (req.method !== method) {
    res.statusCode = 405;
    res.setHeader('Allow', method);
    return res.end();
  }
  try {
    await action();
  } catch {
    res.statusCode = 503;
    res.end('Accesso Treasury temporaneamente indisponibile.');
  }
}

export function currentAdmin(req) {
  return Boolean(adminSubjectForRequest(req));
}
