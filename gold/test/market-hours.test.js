import test from 'node:test';
import assert from 'node:assert/strict';
import '../../public/treasury-market-hours.js';

const {closureFor, countdown}=globalThis.TreasuryMarketHours;
const wallet={broker_server:'MetaQuotes-Demo',environment:'demo',feed_ready:false};
const at=Date.parse;

test('MetaQuotes demo reopens Sunday evening at 18 New York time, across DST',()=>{
 assert.equal(closureFor(wallet,at('2026-11-28T15:23:00Z')).reopensAt,at('2026-11-29T23:00:00Z'));
 assert.equal(closureFor(wallet,at('2026-10-24T15:23:00Z')).reopensAt,at('2026-10-25T22:00:00Z'));
 assert.equal(closureFor(wallet,at('2026-03-07T15:23:00Z')).reopensAt,at('2026-03-08T22:00:00Z'));
 assert.equal(closureFor(wallet,at('2026-11-29T23:00:00Z')),null);
});

test('weekday rollover is distinct from waiting for a quote in the open session',()=>{
 assert.equal(closureFor(wallet,at('2026-11-30T21:30:00Z')).reopensAt,at('2026-11-30T23:00:00Z'));
 assert.equal(closureFor(wallet,at('2026-11-30T12:00:00Z')),null);
 assert.equal(closureFor(wallet,at('2026-11-30T23:00:00Z')),null);
});

test('fresh quotes take precedence and other broker calendars are unknown',()=>{
 const now=at('2026-11-28T15:23:00Z');
 assert.equal(closureFor({...wallet,feed_ready:true},now),null);
 assert.equal(closureFor({...wallet,environment:'live'},now),null);
 assert.equal(closureFor({...wallet,broker_server:'Other'},now),null);
 assert.equal(countdown(at('2026-11-29T23:00:00Z'),now),'1d 7h 37m');
 assert.equal(countdown(now,now),'0m');
});
