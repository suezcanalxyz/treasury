import {createHash,randomBytes} from 'node:crypto';
export const token=()=>randomBytes(32).toString('base64url');
export const isToken=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{43}$/.test(v);
export const digest=v=>createHash('sha256').update(v).digest('hex');
export function accountIdentity(input){
 const login=String(input?.login||''),server=String(input?.server||''),mode=input?.tradeMode;
 if(!/^[0-9]{4,20}$/.test(login)||! /^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$/.test(server)||![0,2].includes(mode))throw new RangeError('Invalid MT5 account');
 return {login,server,environment:mode===0?'demo':'live'};
}
