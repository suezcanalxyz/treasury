import {createHmac, timingSafeEqual} from 'node:crypto';
import {isIP} from 'node:net';

export function rememberedClient(req,key) {
  // Vercel overwrites this header at the edge. Outside Vercel use the socket.
  const ip=process.env.VERCEL==='1'
    ? req.headers['x-forwarded-for']
    : req.socket?.remoteAddress;
  const agent=req.headers['user-agent'];
  if(typeof ip!=='string'||!isIP(ip)||typeof agent!=='string'||!agent||agent.length>2048)return null;
  return createHmac('sha256',key)
    .update(JSON.stringify(['treasury-remembered-client-v1',ip,agent]))
    .digest('hex');
}

export function matchesRememberedClient(req,key,binding) {
  const client=rememberedClient(req,key);
  if(!client||typeof binding!=='string'||!/^[0-9a-f]{64}$/.test(binding))return false;
  return timingSafeEqual(Buffer.from(client,'hex'),Buffer.from(binding,'hex'));
}
