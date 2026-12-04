import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeVembitEvent,normalizeVembitCandles,readVembitSSE,createVembitMarketData} from '../lab/vembit-market-data.mjs';
const at=Date.UTC(2026,11,4,11,17,0);
const e={q:{XAUUSD:[3650,0,at-20,3700,3600],XAGUSD:[43,0,at-100,44,42],EURUSD:[1,0,at+1]}};
test('marks retain provider timestamp and are never represented as bid/ask',()=>{
 const q=decodeVembitEvent(e,['XAUUSD','EURUSD'],at);
 assert.equal(q.length,1);assert.equal(q[0].mark,3650);assert.equal(q[0].bidAskVerified,false);assert.equal(q[0].bid,undefined);assert.equal(q[0].ask,undefined);
 assert.equal(decodeVembitEvent(e,['XAUUSD'],at+20000).length,0);
});
test('SSE handles split frames, comments and repeated observations',async()=>{
 const raw='event: snap\r\ndata: '+JSON.stringify(e)+'\r\n\r\n: hb\n\ndata: '+JSON.stringify(e)+'\n\ndata: '+JSON.stringify({q:{XAUUSD:[3651,0,at]}})+'\n\n';
 async function* chunks(){const b=new TextEncoder().encode(raw);for(let i=0;i<b.length;i+=9)yield b.slice(i,i+9)}
 const out=[];for await(const q of readVembitSSE(chunks(),{symbols:['XAUUSD'],now:()=>at}))out.push(q);
 assert.deepEqual(out.map(q=>q.mark),[3650,3651]);
});
test('candles omit forming and unaligned buckets and preserve gaps',()=>{
 const b=t=>({t,o:3650,h:3651,l:3649,c:3650,v:0});
 const x=normalizeVembitCandles({candles:[b(at-180000),b(at-60000),b(at),b(at-1000)]},'XAUUSD','1m',at);
 assert.equal(x.rows.length,2);assert.equal(x.rejected,1);assert.equal(x.rows[1].t-x.rows[0].t,120000);
 assert.throws(()=>normalizeVembitCandles({candles:[b(at-60000),b(at-60000)]},'XAUUSD','1m',at));
});
test('public stream has no token and only read endpoints exist',async()=>{
 const calls=[];const provider=createVembitMarketData({readToken:'fixture',now:()=>at,fetcher:async(url,options)=>{
 calls.push({url,options});return {ok:true,headers:new Headers({'content-type':'text/event-stream'}),body:(async function*(){yield new TextEncoder().encode('data: '+JSON.stringify(e)+'\n\n')})(),json:async()=>({candles:[]})};
 }});
 for await(const q of provider.stream(['XAUUSD']))assert.equal(q.mark,3650);
 await provider.history('XAUUSD','1m',500,at);
 assert.equal(calls[0].options.headers.Authorization,undefined);assert.equal(calls[1].options.headers.Authorization,'Bearer fixture');
 assert.ok(calls.every(c=>c.options.method==='GET'));assert.equal(provider.order,undefined);
});
