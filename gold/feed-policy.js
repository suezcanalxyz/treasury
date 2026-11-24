import { timingSafeEqual } from 'node:crypto';

export const MAX_LIVE_TICK_AGE_MS = 60_000;
export const MAX_FUTURE_SKEW_MS = 5_000;

export function authorizedFeed(req,secret=process.env.TREASURY_QUOTE_KEY){
 const expected=Buffer.from('Bearer '+(secret||''));
 const provided=Buffer.from(String(req.headers.authorization||''));
 return Boolean(secret&&secret.length>=32&&expected.length===provided.length&&timingSafeEqual(expected,provided));
}
export function validateTick(candidate,now=Date.now(),options={}){
 const {symbol,bid,ask,tickAt}=candidate||{};
 const tickAtMs=new Date(tickAt).getTime();
 if(typeof symbol!=='string'||!/^[a-z0-9._-]{1,32}$/i.test(symbol)
   ||typeof bid!=='number'||typeof ask!=='number'
   ||!Number.isFinite(bid)||!Number.isFinite(ask)||bid<=0||ask<bid
   ||!Number.isFinite(tickAtMs))throw new RangeError('invalid_tick');
 if(tickAtMs>now+MAX_FUTURE_SKEW_MS)throw new RangeError('future_tick');
 if(!options.allowHistorical&&now-tickAtMs>MAX_LIVE_TICK_AGE_MS)throw new RangeError('stale_tick');
 return {symbol,bid,ask,tickAt:new Date(tickAtMs),tickAtMs,spread:ask-bid};
}
export function validateFeedMetadata(input){
 const sourceId=String(input?.sourceId||'');
 const server=String(input?.brokerServer||'');
 const account=String(input?.accountLogin||'');
 const environment=String(input?.environment||'demo');
 const symbol=String(input?.symbol||'');
 const state=String(input?.state||'error');
 if(!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{2,79}$/.test(sourceId)||
   !/^[a-z0-9._-]{1,32}$/i.test(symbol)||
   !['connected','disconnected','stale','error'].includes(state)||
   !['demo','live'].includes(environment)||
   (server&&!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{2,127}$/.test(server))||
   (account&&!/^[0-9]{4,20}$/.test(account)))throw new RangeError('invalid_feed_metadata');
 const lastTickAt=input?.lastTickAt ? new Date(input.lastTickAt) : null;
 if(lastTickAt && (!Number.isFinite(lastTickAt.getTime())||lastTickAt.getTime()>Date.now()+MAX_FUTURE_SKEW_MS))
   throw new RangeError('invalid_last_tick');
 return {sourceId,brokerServer:server||null,accountLogin:account||null,environment,symbol,state,lastTickAt,
   workerVersion:String(input?.workerVersion||'').slice(0,40),
   error:String(input?.error||'').slice(0,300),
 };
}
export async function readJsonBody(req,maxBytes=65536){
 let parsed=req.body;
 if(parsed===undefined){
  const chunks=[];let count=0;
  for await(const chunk of req){
   count+=chunk.length;if(count>maxBytes)throw new RangeError('body_too_large');
   chunks.push(chunk);
  }
  parsed=Buffer.concat(chunks).toString('utf8');
 }
 if(typeof parsed==='string'){
  if(Buffer.byteLength(parsed)>maxBytes)throw new RangeError('body_too_large');
  parsed=JSON.parse(parsed);
 }
 if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)
   ||Buffer.byteLength(JSON.stringify(parsed))>maxBytes)throw new RangeError('invalid_body');
 return parsed;
}

// Account telemetry is display-only; never authorizes order execution.
export function validateWallet(wallet, environment){
 if(wallet==null)return null;
 if(typeof wallet!=='object'||Array.isArray(wallet))throw new RangeError('invalid_wallet');
 const result={};
 for(const key of ['balance','equity','margin','freeMargin','profit']){
  const n=wallet[key];if(typeof n!=='number'||!Number.isFinite(n)||Math.abs(n)>1e12)throw new RangeError('invalid_wallet_amount');result[key]=n;
 }
 if(!/^[A-Z0-9]{3,12}$/.test(wallet.currency||'')||wallet.tradeMode!==(environment==='demo'?0:2))throw new RangeError('invalid_wallet_environment');
 if(wallet.positions!==null&&(!Number.isSafeInteger(wallet.positions)||wallet.positions<0))throw new RangeError('invalid_wallet_positions');
 return {...result,currency:wallet.currency,tradeMode:wallet.tradeMode,positions:wallet.positions};
}
