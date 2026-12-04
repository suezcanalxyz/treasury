import test from 'node:test';
import assert from 'node:assert/strict';
import {createPracticeMarketData,normalizePracticeQuote,normalizePracticeCandles} from '../lab/practice-market-data.mjs';
import {createNativeDemo,advanceNativeDemo,nativeDemoSummary,prepareNativeDemo,nativeHistory} from '../lab/native-demo.mjs';
import {baseDefinition} from '../lab/library-review.mjs';
const at=Date.UTC(2026,10,24,12),source='oanda_practice';
const raw={instrument:'XAU_USD',status:'tradeable',time:new Date(at).toISOString(),bids:[{price:'3500'}],asks:[{price:'3500.15'}]};
const quote=normalizePracticeQuote(raw,'XAUUSD',at);
test('real provider-shaped bid/ask is preserved; no synthetic spread, future or stale price',()=>{
 assert.equal(quote.bid,3500);assert.equal(quote.ask,3500.15);assert.equal(quote.paperOnly,true);
 for(const p of [{...raw,status:'non-tradeable'},{...raw,tradeable:false},{...raw,asks:[]},{...raw,asks:[{price:'3499'}]},{...raw,time:new Date(at+1000).toISOString()},{...raw,time:new Date(at-60000).toISOString()}])
  assert.throws(()=>normalizePracticeQuote(p,'XAUUSD',at));
});
test('only closed historical bid candles are retained; missing, future or duplicate candles are not invented',()=>{
 const b={complete:true,time:new Date(at-60000).toISOString(),bid:{o:'3500',h:'3501',l:'3499',c:'3500'}};
 const data={instrument:'XAU_USD',granularity:'M1',candles:[b,{...b,time:new Date(at).toISOString()},{...b,time:new Date(at-120000).toISOString(),complete:false}]};
 assert.equal(normalizePracticeCandles(data,'XAUUSD','M1',at).length,1);
 assert.throws(()=>normalizePracticeCandles({...data,candles:[b,b]},'XAUUSD','M1',at));
});
test('server adapter requires explicit usage approval and exposes only GET data endpoints',async()=>{
 assert.throws(()=>createPracticeMarketData({accountId:'101-001-123-001',token:'test'}),/usage_not_approved/);
 const calls=[];
 const provider=createPracticeMarketData({accountId:'101-001-123-001',token:'test',licensed:true,now:()=>at,fetcher:async(url,options)=>{
  calls.push({url,method:options.method,redirect:options.redirect});
  return {ok:true,json:async()=>url.includes('/pricing?')?{prices:[raw]}:{instrument:'XAU_USD',granularity:'M1',candles:[]}};
 }});
 assert.deepEqual(await provider.quote('XAUUSD'),quote);assert.deepEqual(await provider.candles('XAUUSD','M1'),[]);
 assert.ok(calls.every(c=>c.method==='GET'&&c.redirect==='error'&&c.url.startsWith('https://api-fxpractice.oanda.com/v3/')));
 assert.equal(provider.order,undefined);await assert.rejects(()=>provider.quote('BAD'));
});
const rows=Array.from({length:600},(_,i)=>{const t=at-(600-i)*60000,c=3400+i*.1;return {symbol:'XAUUSD',source,resolution:'M1',bar_at:new Date(t).toISOString(),closedAt:t+60000,open_price:c-.05,high_price:c+.3,low_price:c-.3,close_price:c}});
test('native demo uses independent virtual state without an MT5 account',()=>{
 const definitions=[baseDefinition('TR-01')],input={definitions,capital:100,at,quote,rows};
 assert.equal(prepareNativeDemo(input).ready,true);
 const a=createNativeDemo(input),b=createNativeDemo(input);
 assert.equal(nativeDemoSummary(a).brokerConnected,false);assert.equal(nativeDemoSummary(a).allocated,100);
 assert.equal(a.walletType,'native_virtual');assert.equal(a.barBasis,'provider_bid');
 advanceNativeDemo(a,{...quote,at:at+1000},at+1000);
 assert.equal(a.quotes,1);assert.equal(b.quotes,0);
 assert.equal(nativeDemoSummary(a).executionEnabled,false);
 advanceNativeDemo(a,{...quote,at:at+2000,source:'reference'},at+2000);
 assert.equal(a.quotes,1);
 advanceNativeDemo(a,{...quote,at:at+2000},at+120000);
 assert.equal(a.quotes,1);
 assert.throws(()=>createNativeDemo({...input,quote:{...quote,at:at-120000}}),/not_ready/);
 assert.throws(()=>createNativeDemo({...input,rows:[]}),/not_ready/);
 assert.equal(nativeHistory([...rows,{...rows[0],source:'reference'}],at).rows.length,600);
});
