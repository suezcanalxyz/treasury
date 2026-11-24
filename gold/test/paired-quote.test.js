import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pairedCredential,validatePairedTick,authorizePairedQuote,markPairedFeed} from '../paired-quote.js';
import {validateTick} from '../feed-policy.js';
import {loadSession} from '../session-view.js';
import {loadWallets} from '../wallet-view.js';
import {readFileSync} from 'node:fs';

const token='a'.repeat(43),now=Date.parse('2026-11-24T13:00:00Z');
const input={symbol:'XAUUSD',bid:3620,ask:3620.15,tickAt:new Date(now).toISOString(),rawTickAt:new Date(now+7200000).toISOString(),timestampOffset:7200,account:{login:'10013784015',server:'MetaQuotes-Demo',tradeMode:0}};
test('paired quotes require exact demo identity and valid broker timestamp correction',()=>{
 const tick=validateTick(input,now);
 assert.equal(validatePairedTick(input,tick).environment,'demo');
 assert.throws(()=>validatePairedTick({...input,account:{...input.account,tradeMode:2}},tick));
 assert.throws(()=>validatePairedTick({...input,timestampOffset:0},tick));
 assert.throws(()=>validatePairedTick({...input,account:{...input.account,server:'Other'}},tick));
 assert.throws(()=>validatePairedTick({...input,symbol:'EURUSD'},{...tick,symbol:'EURUSD'}));
 assert.throws(()=>validateTick(input,now+61000));
 assert.equal(pairedCredential({headers:{authorization:'Bearer '+token}}),token);
 assert.equal(pairedCredential({headers:{authorization:'Bearer bad'}}),null);
});
test('quote permissions require admin, same paired demo account, fresh wallet and non-revoked device',async()=>{
 const calls=[];const db={query:async(q,p)=>{calls.push([q,p]);return {rows:[]};}};
 assert.equal(await authorizePairedQuote(db,token,validatePairedTick(input,validateTick(input,now)),'admin'),null);
 assert.equal(calls.length,1);assert.equal(calls[0][1][1],'admin');
 assert.equal(calls[0][1][2],input.account.login);
 assert.match(calls[0][0],/revoked_at IS NULL/);assert.match(calls[0][0],/wallet_observed_at>now/);
 assert.match(calls[0][0],/c.environment='demo'/);
 assert.equal(await authorizePairedQuote(db,token,{login:'x',server:'x'},''),null);
 assert.equal(calls.length,1);
 await markPairedFeed(db,{id:'uuid',account_login:'1234',broker_server:'demo'},validateTick(input,now));
 assert.equal(calls[1][1][0],'device-uuid');
});
test('readiness is scoped to paired account and freshest matching quote; fixture sessions excluded',async()=>{
 const sql=[];const db={query:async(q,p)=>{sql.push([q,p]);return {rows:[]};}};
 await loadWallets(db,'owner');await loadSession(db,'owner');
 assert.match(sql[0][0],/q.tick_at=pf.last_tick_at/);
 assert.match(sql[0][0],/pf.account_login=c.account_login/);
 assert.match(sql[0][0],/AS feed_ready/);
 assert.match(sql[1][0],/market_source='live_quote'/);
 const actions=readFileSync(new URL('../../api/gold/actions.js',import.meta.url),'utf8');
 assert.match(actions,/w.id===walletId&&w.environment==='demo'&&w.feed_ready/);
 assert.match(actions,/result=feed-not-ready/);
});
