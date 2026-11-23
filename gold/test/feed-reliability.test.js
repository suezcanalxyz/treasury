import {test} from 'node:test';
import assert from 'node:assert/strict';
import {authorizedFeed,validateTick,validateFeedMetadata,readJsonBody} from '../feed-policy.js';
import {aggregateMinuteCandles} from '../minute-candles.js';

const now=Date.parse('2026-11-23T19:00:00.000Z');
const quote=(time=now)=>({symbol:'XAUUSD',bid:4100.2,ask:4100.5,tickAt:new Date(time).toISOString()});

test('accepts fresh real broker observations and rejects stale or future replay',()=>{
 const validated=validateTick(quote(),now);
 assert.equal(validated.bid,4100.2);
 assert.equal(validated.spread,0.3000000000001819);
 assert.throws(()=>validateTick(quote(now-61000),now),/stale_tick/);
 assert.throws(()=>validateTick(quote(now+6000),now),/future_tick/);
 assert.equal(validateTick(quote(now-61000),now,{allowHistorical:true}).tickAtMs,now-61000);
});

test('rejects invalid symbols, nonfinite bid/ask and inverted spreads',()=>{
 assert.throws(()=>validateTick({...quote(),bid:NaN},now),/invalid_tick/);
 assert.throws(()=>validateTick({...quote(),ask:4099},now),/invalid_tick/);
 assert.throws(()=>validateTick({...quote(),symbol:'XAU/USD;DROP TABLE'},now),/invalid_tick/);
});

test('broker worker key is mandatory and never authorizes anonymous requests',()=>{
 const req={headers:{authorization:'Bearer '+'x'.repeat(48)}};
 assert.equal(authorizedFeed(req,'x'.repeat(48)),true);
 assert.equal(authorizedFeed(req,'x'.repeat(49)),false);
 assert.equal(authorizedFeed({headers:{}},'x'.repeat(48)),false);
 assert.equal(authorizedFeed(req,''),false);
});

test('heartbeat validates identity, market, environment and timestamps',()=>{
 const meta=validateFeedMetadata({sourceId:'mt5-123456-gold',symbol:'XAUUSD',
  brokerServer:'MetaQuotes-Demo',accountLogin:'123456',environment:'demo',
  workerVersion:'mt5-feed/2.0',state:'connected'});
 assert.equal(meta.sourceId,'mt5-123456-gold');
 assert.throws(()=>validateFeedMetadata({...meta,accountLogin:'broker-password'}),/invalid_feed_metadata/);
 assert.throws(()=>validateFeedMetadata({...meta,environment:'unknown'}),/invalid_feed_metadata/);
});

test('node accepts a pre-parsed JSON request body without reading the network',async()=>{
 const data=await readJsonBody({body:{symbol:'XAUUSD',bid:1,ask:2}});
 assert.equal(data.bid,1);
});

test('minute candle aggregates OHLC correctly when historical ticks arrive out of order',()=>{
 const ts=Date.parse('2026-11-23T19:00:00Z');
 const points=[
  {symbol:'XAUUSD',bid:11,ask:11.2,tickAt:new Date(ts+30000).toISOString()},
  {symbol:'XAUUSD',bid:9,ask:9.2,tickAt:new Date(ts+10000).toISOString()},
  {symbol:'XAUUSD',bid:15,ask:15.2,tickAt:new Date(ts+50000).toISOString()},
 ];
 const candles=aggregateMinuteCandles(points);
 assert.equal(candles.length,1);
 assert.equal(candles[0].open_mid,9.1);
 assert.equal(candles[0].close_mid,15.1);
 assert.equal(candles[0].high_mid,15.1);
 assert.equal(candles[0].low_mid,9.1);
 assert.match(candles[0].bucket,/19:00:00/);
});
