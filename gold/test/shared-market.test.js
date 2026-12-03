import test from 'node:test';
import assert from 'node:assert/strict';
import {parseObservation,normalizeCandles,readHistoryPage,readMarketSnapshot} from '../shared-market.js';
test('observations retain source and cannot masquerade as broker quotes',()=>{
 const now=Date.now(),q=parseObservation('XAUUSD',[3500,1,now,3600,3400],now);
 assert.equal(q.fresh,true);assert.equal(q.bid,null);assert.equal(q.ask,null);assert.equal(q.executionEnabled,false);
 assert.equal(parseObservation('XAUUSD',[3500,1,now-61000],now).fresh,false);
 assert.throws(()=>parseObservation('XAUUSD',[3500,1,now+6000],now));
});
test('candles sorted, deduplicated and forming bar marked',()=>{
 const now=Date.now(),a={t:now-120000,o:1,h:3,l:1,c:2},b={...a,t:now-1000};
 assert.deepEqual(normalizeCandles([b,a,a],'1m',now).map(x=>x.closed),[true,false]);
 assert.throws(()=>normalizeCandles([{...a,l:3}],'1m',now));
});
test('missing history key is explicit, never fabricated',async()=>{
 const x=await readHistoryPage('XAUUSD','1m',{key:''});
 assert.equal(x.status,'key_required');assert.deepEqual(x.candles,[]);assert.equal(x.complete,false);
});
test('history paging uses exclusive timestamp and read-only method',async()=>{
 const t=Date.now()-120000,end=t+60000;
 const x=await readHistoryPage('XAUUSD','1m',{key:'test',end,fetcher:async(url,options)=>{
 assert.equal(new URL(url).searchParams.get('end'),String(end));assert.equal(options.method,undefined);
 return new Response(JSON.stringify({candles:[{t,o:2,h:3,l:1,c:2}]}));
 }});
 assert.equal(x.nextEnd,t);assert.equal(x.candles.length,1);assert.equal(x.complete,false);
});
test('snapshot reads a public SSE frame',async()=>{
 const t=Date.now(),q=await readMarketSnapshot('XAUUSD',{fetcher:async()=>new Response('event: snap\ndata: '+JSON.stringify({q:{XAUUSD:[3500,0,t]}})+'\n\n')});
 assert.equal(q.t,t);assert.equal(q.price,3500);
});
