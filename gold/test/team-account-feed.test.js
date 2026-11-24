import {test} from 'node:test';
import assert from 'node:assert/strict';
import {accountTickIdentity,authorizeAccountFeed,saveAccountTick,loadAccountFeed} from '../account-feed.js';
const tick={symbol:'XAUUSD',tickAt:new Date('2026-11-24T14:00:00Z'),bid:3600,ask:3600.2};
const packet=mode=>({account:{login:'123456',server:'Broker-Server',tradeMode:mode},rawTickAt:tick.tickAt.toISOString(),timestampOffset:0});
test('same launcher protocol accepts both demo and live telemetry',()=>{
 assert.equal(accountTickIdentity(packet(0),tick).environment,'demo');
 assert.equal(accountTickIdentity(packet(2),tick).environment,'live');
 assert.throws(()=>accountTickIdentity(packet(1),tick));
});
test('account ownership and membership are required for telemetry',async()=>{
 const calls=[];const db={query:async(q,p)=>{calls.push([q,p]);return {rows:[]};}};
 assert.equal(await authorizeAccountFeed(db,'a'.repeat(43),accountTickIdentity(packet(2),tick),'admin'),null);
 assert.equal(calls[0][1][4],'live');
 assert.match(calls[0][0],/workspace_member/);
 assert.match(calls[0][0],/c.author_subject/);
 assert.match(calls[0][0],/d.revoked_at IS NULL/);
 await loadAccountFeed(db,'owner','connection');
 assert.deepEqual(calls[1][1],['connection','owner']);
 assert.match(calls[1][0],/c.author_subject=\$2/);
});
test('account quote storage is isolated and duplicate ticks do not advance state',async()=>{
 const calls=[];const db={query:async(q,p)=>{calls.push([q,p]);return {rowCount:0};}};
 assert.equal(await saveAccountTick(db,{connection_id:'one',device_id:'d'},tick),false);
 assert.equal(calls.length,1);assert.equal(calls[0][1][0],'one');
});
