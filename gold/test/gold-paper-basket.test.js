import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceResearchPaper,candidateConfig,installGoldCandidates,GOLD_CANDIDATES,loadBrokerWarmup,seedResearchPaper,canWarmRunningLeg,warmRunningDemo} from '../lab/paper-basket.js';
import {GoldResearch} from '../lab/research-momentum.mjs';
import {portfolioState,closePaper,appendTrade} from '../paper-ledger.js';
import {loadAutoPool,selectAutoStrategy} from '../auto.js';
import {renderDashboard} from '../dashboard.js';
import {readFileSync} from 'node:fs';
const settings=id=>({engine:'gold-research-v1',candidateId:id,maxSlippageUsd:.1});
const q=(at,mid)=>({at,bid:mid-.025,ask:mid+.025,symbol:'XAUUSD'});
test('five fixed candidates are distinct and price-only with no calendar claims',()=>{
 assert.equal(GOLD_CANDIDATES.length,5);assert.equal(new Set(GOLD_CANDIDATES.map(c=>c.id)).size,5);
 for(const c of GOLD_CANDIDATES){const x=candidateConfig(c.id);assert.equal(x.riskPct,.25);assert.equal(x.maxDrawdownPct,3);assert.equal(x.macroFilter,false);assert.equal(x.calendarVerified,false);}
});
test('candidate installation is idempotent, owner scoped, immutable revision 1 and never grants approval',async()=>{
 const rows=new Map(),calls=[];const db={query:async(sql,args)=>{calls.push(sql);if(sql.startsWith('INSERT')){const [id,title,...rest]=args;const key=id+':'+args[7];if(!rows.has(key))rows.set(key,{strategy_id:id,revision:1,title,settings:JSON.parse(args[6])});return {rows:[]};}return {rows:[rows.get(args[0]+':'+args[1])]};}};
 const a=await installGoldCandidates(db,'memberA'),b=await installGoldCandidates(db,'memberA'),c=await installGoldCandidates(db,'memberB');
 assert.deepEqual(a,b);assert.ok(a.every((r,i)=>r.strategy_id!==c[i].strategy_id));assert.equal(rows.size,10);assert.ok(calls.every(x=>!x.includes('strategy_paper_approval')));
});
test('research snapshot survives JSON round trip and duplicate, stale and wrong-symbol quotes do not move equity',()=>{
 const at=Date.UTC(2026,10,24,12),s=settings('GOLD-001');const a=advanceResearchPaper(null,s,100,q(at,3500),at);const persisted=JSON.parse(JSON.stringify(a));assert.equal(a.warmup.ready,false);assert.equal(a.equity,100);assert.equal(a.position,null);
 assert.deepEqual(advanceResearchPaper(persisted,s,100,q(at,3501),at),persisted);
 assert.deepEqual(advanceResearchPaper(persisted,s,100,q(at+1,3501),at+70000),persisted);
 assert.deepEqual(advanceResearchPaper(persisted,s,100,{...q(at+1,3501),symbol:'EURUSD'},at+1),persisted);
 assert.throws(()=>advanceResearchPaper(persisted,settings('GOLD-002'),100,q(at+1,3501),at+1),/snapshot mismatch/);
 const b=advanceResearchPaper(persisted,s,100,q(at+900000,3505),at+900000);assert.equal(b.warmup.m15,1);assert.equal(persisted.research.b15.n,0);
});
test('persisted paper adapter exactly matches direct research engine on multiple observed sessions',()=>{
 const capital=10000,s=settings('GOLD-001'),direct=new GoldResearch({capital,config:candidateConfig('GOLD-001')});
 let state=null;
 const start=Date.UTC(2026,10,2);
 for(let n=0;n<14*24*4;n++){
  const at=start+n*900000,price=3500+n*.75, tick=q(at,price);
  // Minute samples within each 15m bar ensure normal gap/trigger checks.
  for(let j=0;j<15;j++){const t=q(at+j*60000,price+j*.05);direct.tick(t);state=advanceResearchPaper(state,s,capital,t,t.at);}
  state=JSON.parse(JSON.stringify(state));
 }
 assert.equal(state.warmup.ready,true);assert.ok(state.tradeCount>0);
 assert.equal(state.tradeCount,direct.trades.length);assert.ok(Math.abs(state.equity-direct.equity)<1e-9);
 assert.ok(Math.abs(state.realized-direct.realized)<1e-9);assert.equal(state.position?.side,direct.position?(direct.position.direction===1?'long':'short'):undefined);
});
test('portfolio holds separate candidate positions and manual stop includes modeled round-trip commission',()=>{
 const s=settings('GOLD-001'),at=Date.UTC(2026,10,24);
 const state={position:{side:'long',entry:3500,ounces:.02,openedAt:at},realized:0,tradeCount:0,trades:[],equity:100};
 const result=closePaper(state,s,100,{at:at+60000,bid:3510,ask:3510.15});assert.equal(result.position,null);assert.ok(Math.abs(result.realized-.196)<1e-9);
 const p=portfolioState({capital_usd:200,mode:'manual'},[{strategy_id:'a',revision:1,allocated_usd:100,paper_state:result},{strategy_id:'b',revision:1,allocated_usd:100,paper_state:{equity:99,realized:-1,tradeCount:1}}]);
 assert.ok(Math.abs(p.equity-199.196)<1e-9);
});
test('auto refuses experimental even if settings or approval are forged, and prefers measured evidence',async()=>{
 const time=Date.UTC(2026,10,24,13),ticks=Array.from({length:15},(_,i)=>({at:time-(14-i)*1000,mid:3500+i*.02}));
 const base={strategy_id:'a',revision:1,settings:{riskPct:.5,maxSpreadUsd:.5,stopUsd:5}};
 const result=selectAutoStrategy([{...base,strategy_id:'x',settings:{...base.settings,engine:'gold-research-v1'},performanceScore:100},{...base,performanceScore:60},{...base,strategy_id:'b',performanceScore:90}],{bid:3500,ask:3500.15,tickAt:time,ticks},time);
 assert.equal(result.strategy.strategy_id,'b');assert.equal(result.candidates.length,2);
 let query;await loadAutoPool({query:async(...args)=>{query=args;return {rows:[]};}},'member',['a:1']);assert.deepEqual(query[1],['member',['a:1']]);assert.match(query[0],/completed_paper/);assert.match(query[0],/gold-research-v1/);assert.match(query[0],/HAVING COUNT/);
});
test('Gold ×5 start is explicit and experimental candidates remain ineligible for auto approval',()=>{
 const html=renderDashboard({});assert.match(html,/data-broker-mode="gold_basket"/);assert.match(html,/name="gold_basket"/);assert.match(html,/name="gold_candidate"/);assert.match(html,/name="budget_per_strategy"/);assert.match(html,/value="gold:GOLD-001"/);
 const js=readFileSync(new URL('../../api/gold/actions.js',import.meta.url),'utf8');assert.match(js,/goldBasket&&Number\(capitalRaw\)<500/);assert.match(js,/isExperimental\(s.settings\)/);
 const feed=readFileSync(new URL('../../api/gold/quote.js',import.meta.url),'utf8');assert.match(feed,/isExperimental\(leg.settings\)\?advanceResearchPaper:advancePaper/);
});

test('complete recent broker OHLC seeds indicators without historical trades; stale history does not seed',async()=>{
 const now=Date.UTC(2026,10,24,12,0),rows=[];
 for(const [res,step,n] of [['H1',3600000,240],['M1',60000,1440]])for(let i=n;i>0;i--){const t=now-i*step,p=3500+(n-i)*.01;rows.push({resolution:res,bar_at:new Date(t).toISOString(),open_price:p,high_price:p+.1,low_price:p-.1,close_price:p});}
 const db={query:async()=>({rows})};const seed=await loadBrokerWarmup(db,'wallet','owner',now);assert.ok(seed);assert.equal(seed.b4.length,60);assert.equal(seed.b15.length,96);
 const st=seedResearchPaper(settings('GOLD-001'),100,seed);assert.equal(st.warmup.ready,true);assert.equal(st.position,null);assert.equal(st.tradeCount,0);assert.equal(st.equity,100);
 const next=advanceResearchPaper(JSON.parse(JSON.stringify(st)),settings('GOLD-001'),100,q(now,3500),now);assert.equal(next.warmup.source,'broker_bid_ohlc');assert.equal(next.tradeCount,0);
 assert.equal(await loadBrokerWarmup(db,'wallet','owner',now+86400000),null);
});

test('simple selector counts fixed five, single candidate and Auto separately; server checks exact total',()=>{
 const html=renderDashboard({});assert.match(html,/Budget per strategy/);assert.match(html,/Total session allocation/);assert.doesNotMatch(html,/data-broker-mode="manual"|data-broker-mode="basket"/);
 for(const c of GOLD_CANDIDATES)assert.ok(html.includes('value="gold:'+c.id+'"'));
 const js=readFileSync(new URL('../../public/treasury-workspace.js',import.meta.url),'utf8');
 assert.ok(js.includes("brokerMode==='gold_basket'?5:brokerMode==='auto'?Math.min(3,approvedOptions().length)"));
 assert.ok(js.includes('Math.round(Number(allocation?.value)*100)*planCount()/100'));
 const api=readFileSync(new URL('../../api/gold/actions.js',import.meta.url),'utf8');
 assert.ok(api.includes('Math.round(Number(capitalRaw)*100)!==Math.round(Number(perRaw)*100)*count'));
 assert.ok(api.includes('s.settings.candidateId===goldCandidate'));
});

test('running research warmup never changes traded, halted, or funded differently legs',()=>{
 const leg={active:true,settings:settings('GOLD-001'),allocated_usd:100,paper_state:{equity:100,realized:0,tradeCount:0,warmup:{ready:false}}};
 assert.equal(canWarmRunningLeg(leg),true);
 for(const patch of [{position:{}},{tradeCount:1},{halted:true},{equity:99},{realized:1},{warmup:{ready:true}}])assert.equal(canWarmRunningLeg({...leg,paper_state:{...leg.paper_state,...patch}}),false);
});
test('incoming authentic history initializes only untouched active legs without creating trades',async()=>{
 const now=Date.UTC(2026,10,24,12),rows=[];
 for(const [res,step,n] of [['H1',3600000,240],['M1',60000,1440]])for(let i=n;i>0;i--){const t=now-i*step;rows.push({resolution:res,bar_at:new Date(t).toISOString(),open_price:3500,high_price:3501,low_price:3499,close_price:3500});}
 const leg={id:'leg',active:true,settings:settings('GOLD-001'),allocated_usd:100,paper_state:{equity:100,realized:0,tradeCount:0,lastTick:now,warmup:{ready:false},decisions:{warmup:1}}};
 const writes=[];const db={query:async(sql,args)=>{if(sql.startsWith('SELECT id FROM'))return {rows:[{id:'demo'}]};if(sql.startsWith('SELECT l.*'))return {rows:[leg,{...leg,id:'traded',paper_state:{...leg.paper_state,tradeCount:1}}]};if(sql.includes('account_candle_archive'))return {rows};writes.push(args);return {rows:[]};}};
 assert.equal(await warmRunningDemo(db,'account','owner'),1);assert.equal(writes.length,1);
 const st=JSON.parse(writes[0][1]);assert.equal(st.equity,100);assert.equal(st.tradeCount,0);assert.equal(st.lastTick,now);assert.equal(st.warmup.ready,true);assert.equal(st.decisions.warmup,1);
});

test('native M15 candles seed warmup even if broker M1 cache is stale, but stale native M15 is rejected',async()=>{
 const now=Date.UTC(2026,10,24,20),rows=[];
 for(const [res,step,n,lag] of [['H1',3600000,240,0],['M15',900000,80,0],['M1',60000,1440,18*3600000]])for(let i=n;i>0;i--){const t=now-lag-i*step;rows.push({resolution:res,bar_at:new Date(t).toISOString(),open_price:3500,high_price:3501,low_price:3499,close_price:3500});}
 const db={query:async()=>({rows})};const seed=await loadBrokerWarmup(db,'wallet','owner',now);assert.ok(seed);assert.equal(seed.b15.at(-1).t,now-900000);
 const stale={query:async()=>({rows:rows.filter(r=>r.resolution!=='M15'||Date.parse(r.bar_at)<now-3600000)})};assert.equal(await loadBrokerWarmup(stale,'wallet','owner',now),null);
});
