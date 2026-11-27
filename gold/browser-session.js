import {randomBytes,createHash} from 'node:crypto';
export const SESSION_IDLE=30*86400;
export const SESSION_ABSOLUTE=90*86400;
export const RENEW_WINDOW=7*86400;
const digest=value=>createHash('sha256').update(value).digest('hex');
const valid=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value);
export async function createRememberedSession(db,subject,remembered=true){
 const token=randomBytes(32).toString('base64url');
 if(!remembered){await db.query(`INSERT INTO treasury.browser_session(token_digest,subject,expires_at,absolute_expires_at) VALUES($1,$2,now()+interval '30 minutes',now()+interval '30 minutes')`,[digest(token),subject]);return token;}
 await db.query(`INSERT INTO treasury.browser_session(token_digest,subject,expires_at,absolute_expires_at)
 VALUES($1,$2,now()+interval '30 days',now()+interval '90 days')`,[digest(token),subject]);
 return token;
}
export async function verifyRememberedSession(db,subject,token){
 if(!valid(token))return null;
 const {rows:[row]}=await db.query(`SELECT expires_at,absolute_expires_at FROM treasury.browser_session
 WHERE token_digest=$1 AND subject=$2 AND revoked_at IS NULL AND expires_at>now() AND absolute_expires_at>now()`,[digest(token),subject]);
 return row||null;
}
export async function renewRememberedSession(db,subject,token){
 if(!valid(token))return null;
 const {rows:[row]}=await db.query(`UPDATE treasury.browser_session SET expires_at=LEAST(absolute_expires_at,now()+interval '30 days')
 WHERE token_digest=$1 AND subject=$2 AND revoked_at IS NULL AND expires_at>now() AND absolute_expires_at>now()
 AND expires_at<now()+interval '7 days' RETURNING expires_at`,[digest(token),subject]);
 return row||null;
}
export async function revokeRememberedSession(db,subject,token){
 if(!valid(token))return;
 await db.query('UPDATE treasury.browser_session SET revoked_at=now() WHERE token_digest=$1 AND subject=$2 AND revoked_at IS NULL',[digest(token),subject]);
}
