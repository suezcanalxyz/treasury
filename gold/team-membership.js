export const normalizeEmail=value=>{
 const email=String(value||'').trim().toLowerCase();
 if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new RangeError('Invalid email');
 return email;
};
export async function enrollInvitedMember(db,claims){
 if(claims?.email_verified!==true||typeof claims.sub!=='string'||!claims.sub||claims.sub.length>200)return false;
 let email;try{email=normalizeEmail(claims.email);}catch{return false;}
 const {rows:[row]}=await db.query(`WITH invitation AS (
 UPDATE treasury.workspace_invite SET redeemed_at=now(),redeemed_by=$1
 WHERE email=$2 AND redeemed_at IS NULL AND expires_at>now()
 AND NOT EXISTS(SELECT 1 FROM treasury.workspace_member WHERE subject=$1)
 RETURNING email,display_name),
 member AS (
 INSERT INTO treasury.workspace_member(subject,enabled) SELECT $1,true FROM invitation
 ON CONFLICT DO NOTHING RETURNING subject,enabled),
 profile AS (
 INSERT INTO treasury.treasury_user_profile(author_subject,nickname)
 SELECT member.subject,CASE WHEN invitation.display_name ~ '^[a-zA-Z0-9_][a-zA-Z0-9_-]{2,31}$' THEN invitation.display_name ELSE 'Member-'||left(member.subject,8) END
 FROM member CROSS JOIN invitation
 ON CONFLICT(author_subject) DO NOTHING RETURNING author_subject)
 SELECT enabled FROM member`,[claims.sub,email]);
 return row?.enabled===true;
}
export async function manageMembership(db,actor,action,value,displayName){
 if(action==='invite'){
 const email=normalizeEmail(value);
 const name=String(displayName||'').trim();
 if(name.length>80)throw new RangeError('Invalid display name');
 await db.query(`INSERT INTO treasury.workspace_invite(email,added_by,display_name) VALUES($1,$2,$3)
 ON CONFLICT(email) DO UPDATE SET added_by=excluded.added_by,display_name=excluded.display_name,added_at=now(),expires_at=now()+interval '7 days'
 WHERE treasury.workspace_invite.redeemed_at IS NULL`,[email,actor,name||null]);return;
 }
 if(action==='cancel'){
 await db.query('DELETE FROM treasury.workspace_invite WHERE email=$1 AND redeemed_at IS NULL',[normalizeEmail(value)]);return;
 }
 if(!['enable','disable'].includes(action)||!/^[0-9a-f-]{36}$/i.test(String(value)))throw new RangeError('Invalid member action');
 if(value===actor)throw new RangeError('Cannot disable administrator');
 await db.query(`WITH membership AS (UPDATE treasury.workspace_member SET enabled=$2 WHERE subject=$1 RETURNING subject) UPDATE treasury.browser_session SET revoked_at=now() WHERE subject IN(SELECT subject FROM membership) AND NOT $2 AND revoked_at IS NULL`,[value,action==='enable']);
}
