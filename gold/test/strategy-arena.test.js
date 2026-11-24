import test from 'node:test';
import assert from 'node:assert/strict';
import {STRATEGIES,evaluate,evaluatePriceOnly} from '../lab/strategy-library.mjs';
import {createArena,advanceArena,arenaSelection,arenaSummary,brokerSeed} from '../lab/arena.mjs';
import {advanceActiveArena,stopArena} from '../lab/arena-store.mjs';
const at=Date.UTC(2026,10,24,12),q=(t,bid=3500)=>({at:t,bid,ask:bid+.15});
const seedRows=(res,min,n)=>Array.from({length:n},(_,i)=>({resolution:res,bar_at:new Date(at-(n-i)*min*60000).toISOString(),open_price:3500,high_price:3501,low_price:3499,close_price:3500}));
test('29 candidates, scoped selection and equal independent virtual capital',()=>{
 assert.equal(arenaSelection().length,29);assert.equal(arenaSelection('BO').length,6);assert.equal(arenaSelection('TR','ASIA')[0].id,'TR-02');assert.throws(()=>arenaSelection('x'));
 const a=createArena({ids:STRATEGIES.map(s=>s.id),capital:100,at});assert.equal(arenaSummary(a).allocated,2900);assert.equal(arenaSummary(a).equity,2900);assert.equal(arenaSummary(a).rows.filter(s=>s.external).length,7);assert.equal(a.quotes,0);
});
test('price-only branch cannot unlock externally dependent or strictly gated strategies',()=>{
 const input={...q(at),quoteAt:at,bars:[],context:{},riskState:{allowed:true}};
 assert.equal(evaluate('TR-01',input).reason,'market_calendar_unverified_or_closed');
 for(const id of ['EV-01','IM-01','MR-04'])assert.equal(evaluatePriceOnly(id,input).reason,'external_evidence_unavailable');
 assert.equal(evaluatePriceOnly('TR-01',{...input,at:Date.UTC(2026,10,24,21),quoteAt:Date.UTC(2026,10,24,21)}).reason,'analytical_hours');
});
test('broker seed only includes complete closed bars and prefers native M15',()=>{
 const rows=[...seedRows('M1',1,1800),...seedRows('H1',60,480),...seedRows('M15',15,80)];
 const s=brokerSeed(rows,at);assert.equal(s[1].length,120);assert.equal(s[5].length,120);assert.equal(s[15].length,120);assert.equal(s[60].length,120);assert.equal(s[240].length,120);
 assert.ok(s[15].every(b=>b.t+900000<=at));const hole=brokerSeed(seedRows('M1',1,5).slice(1),at);assert.equal(hole[5].length,0);
});
test('sampled bars require coverage; checkpoint roundtrip and repeated observations are idempotent',()=>{
 const a=createArena({ids:['TR-01','EV-01'],capital:100,at});
 for(let i=1;i<=65;i++)advanceArena(a,q(at+i*1000));
 assert.equal(a.bars[1].closed.length,1);assert.equal(a.quotes,65);assert.equal(a.legs[1].reason,'external_evidence_unavailable');
 const b=JSON.parse(JSON.stringify(a));advanceArena(b,q(at+65000));assert.deepEqual(b,a);
 advanceArena(b,q(at+120000));assert.equal(b.bars[1].closed.length,1);
});
test('actual quote exit and gap cost update trade metrics, never fill at hypothetical stop',()=>{
 const a=createArena({ids:['TR-01'],capital:100,at}),l=a.legs[0];
 l.position={side:1,entry:3500,openedAt:at,ounces:.02,stopUsdPerOz:2,targetUsdPerOz:3,holdMin:30};
 advanceArena(a,q(at+1000,3495));assert.equal(l.position,null);assert.equal(l.trades,1);assert.ok(Math.abs(l.realized+.104)<1e-8);assert.equal(l.recent[0].exit,3494.9);assert.equal(arenaSummary(a).rows[0].winRate,0);
});
test('checkpoint batch reads only owner/connection cursor; stops retain last mark',async()=>{
 const state=createArena({ids:['TR-01'],capital:100,at}),calls=[];
 const db={query:async(sql,args)=>{calls.push({sql,args});if(sql.startsWith('SELECT * FROM treasury.gold_arena'))return {rows:[{id:'arena',state}]};if(sql.startsWith('SELECT tick_at'))return {rows:[{tick_at:new Date(at+1000),bid:3500,ask:3500.15}]};return {rows:[]};}};
 assert.equal(await advanceActiveArena(db,'owner','wallet',new Date(at+1000)),true);assert.match(calls[0].sql,/author_subject=\$1 AND connection_id=\$2/);assert.match(calls[0].sql,/FOR UPDATE SKIP LOCKED/);assert.deepEqual(calls[1].args,['wallet',new Date(at),new Date(at+1000)]);assert.equal(JSON.parse(calls.find(c=>c.sql.startsWith('UPDATE treasury.gold_arena')).args[1]).quotes,1);
 assert.equal(await stopArena(db,'owner'),null);assert.match(calls.at(-1).sql,/author_subject=\$1/);
});

test('actual completed sampled pullback generates only a prospective virtual entry and exit',()=>{
 const bars=Array.from({length:100},(_,i)=>{const c=3500+i*.8;return {t:at-(100-i)*300000,o:c-.5,h:c+1.5,l:c-1.5,c};});
 const a=createArena({ids:['TR-01'],capital:100,at,seed:{5:bars}});
 for(let i=1;i<=300;i++)advanceArena(a,q(at+i*1000,3571.2+9*i/300));
 const l=a.legs[0];assert.ok(l.position,l.reason);assert.equal(l.position.openedAt,at+300000);assert.equal(l.position.side,1);assert.ok(l.position.ounces*l.position.entry<=100);assert.equal(l.trades,0);
 const p=l.position;advanceArena(a,q(at+301000,p.entry+p.targetUsdPerOz+.2));assert.equal(l.trades,1);assert.equal(l.position,null);assert.ok(l.realized>0);
});
