import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBotPrompt } from '../prompt.js';
import { summarizeMarketQuote } from '../market-analysis.js';
import { bridgeSignature } from '../../api/gold/mt5-bridge.js';
import { renderDashboard } from '../dashboard.js';

test('no-code prompt maps only supported numeric risk and timing rules',()=>{
 const v=parseBotPrompt('XAUUSD timeframe 5 fast MA 10 slow MA 30 risk 0.5 stop loss 5 take profit 10 entry at 09:00 UTC');
 assert.deepEqual(v.proposed,{stopValue:5,targetValue:10,riskPct:0.5,fastPeriod:10,slowPeriod:30,timeframe:5,tradeWindowStart:'09:00'});
});
test('unsupported indicators are NOT silently executed',()=>{
 const v=parseBotPrompt('use RSI and MACD risk 1');
 assert.equal(v.proposed.riskPct,1);
 assert.match(v.warning,/not yet executable/);
});
test('prompt has length/risk gates and no invented parameters',()=>{
 assert.throws(()=>parseBotPrompt(''),RangeError);
 assert.deepEqual(parseBotPrompt('buy when the stars align').proposed,{});
 assert.equal(parseBotPrompt('risk 50').proposed.riskPct,undefined);
});
test('market observations stay attached to quote provenance',()=>{
 const a=summarizeMarketQuote({symbol:'XAUUSD',bid:2010.1,ask:2010.3,tickAt:'2026-11-23T18:00:00Z'});
 assert.equal(a.spread,0.20000000000004547);
 assert.equal(a.source,'signed_quote_worker');
 assert.throws(()=>summarizeMarketQuote({symbol:'XAUUSD',bid:100,ask:80,tickAt:new Date()}),RangeError);
});
test('MetaTrader bridge proof uses canonical HMAC data and no trading flag',()=>{
 const p={connection_id:'11111111-1111-4111-8111-111111111111',nonce:'22222222-2222-4222-8222-222222222222',
 login:'12345678',server:'Broker-Demo',timestamp:1795450000000};
 const secret='s'.repeat(48);
 assert.equal(bridgeSignature(secret,p),bridgeSignature(secret,{...p}));
 assert.notEqual(bridgeSignature(secret,p),bridgeSignature(secret,{...p,login:'12345679'}));
});
test('compact workspace has manual observations and MT5 linkage but no bot prompt or live orders',()=>{
 const page=renderDashboard({profile:{nickname:'republic'},mt5Connections:[]});
 assert.doesNotMatch(page,/id="prompt-form"/);assert.match(page,/id="observation-form"/);
 assert.match(page,/account=1#connection/);
 assert.match(page,/PAPER MODE/);
 assert.match(page,/Manage wallet in Account/);
 assert.doesNotMatch(page,/class="tool-nav"/);
 assert.doesNotMatch(page,/<footer/);
 assert.doesNotMatch(page,/name="action" value="live-order"/);
});
