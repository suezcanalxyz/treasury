import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadSession} from '../session-view.js';
import {renderDashboard} from '../dashboard.js';
import {readFileSync} from 'node:fs';
test('strategy groups retain independent allocated funds and exact P&L from paper leg snapshots',async()=>{
 const snapshots=[{id:'a',slot_number:1,strategy_id:'one',revision:2,title:'Momentum',allocated_usd:'100',active:true,paper_state:{equity:101.2,realized:1,tradeCount:2}},{id:'b',slot_number:2,strategy_id:'two',revision:1,title:'Pullback',allocated_usd:'100',active:false,paper_state:{equity:99.1,realized:-.9,tradeCount:1,halted:true}}];
 let n=0;const db={query:async()=>({rows:++n===1?[{id:'demo',capital_usd:200,mode:'manual',paper_state:{equity:200.3,realized:.1,tradeCount:3},started_at:'2026-11-24T17:00:00Z'}]:n===2?snapshots:[]})};
 const s=await loadSession(db,'member');assert.equal(s.groups.length,2);assert.equal(s.groups[0].revision,2);assert.equal(s.groups[0].equity,101.2);assert.ok(Math.abs(s.groups[0].pnl-1.2)<1e-9);assert.ok(Math.abs(s.groups[1].pnl+.9)<1e-9);assert.equal(s.groups[1].halted,true);assert.equal(s.groups[0].rotating,false);
});
test('session summary and feed metadata are above right-hand controls, five candidates are explicitly research only',()=>{
 const html=renderDashboard({sessions:[{id:'demo',capital_usd:500,started_at:'2026-11-24T17:00:00Z',paper_state:{equity:502}}]});
 const side=html.indexOf('class="sidebar right"'),counter=html.indexOf('id="desk-equity-now"'),meta=html.indexOf('class="chart-meta"'),trades=html.indexOf('class="session-trades"');
 assert.ok(side<counter&&counter<meta&&meta<trades);assert.match(html,/id="desk-equity-now">\$502\.00/);assert.match(html,/id="desk-equity-allocated">\$500\.00/);assert.match(html,/id="session-duration"/);assert.match(html,/All five experimental GOLD strategies/);for(let i=1;i<=5;i++)assert.match(html,new RegExp('GOLD-00'+i));assert.doesNotMatch(html,/data-broker-mode="basket"/);assert.match(html,/data-broker-mode="gold_basket"/);assert.match(html,/id="top-session-total" class="top-session-total">\$502\.00 \/ \$500\.00/);
});
test('news display relative time and preserves machine-readable publication date',()=>{
 const date=new Date(Date.now()-7200000).toISOString();const html=renderDashboard({headlines:{items:[{title:'Test headline',url:'https://www.federalreserve.gov/',topic:'Macro',source:'Fed',publishedAt:date}]}});
 assert.ok(html.includes('<time datetime="'+date+'">2h ago</time>'));
 const js=readFileSync(new URL('../../public/treasury-news.js',import.meta.url),'utf8');assert.match(js,/RelativeTimeFormat/);assert.match(js,/prefers-reduced-motion/);assert.match(js,/setInterval\(refresh,60000\)/);
});
test('Arena is visible in primary dashboard navigation and direct launch controls',()=>{
 const html=renderDashboard({});assert.match(html,/class="arena-nav" href="\/gold-arena.html"/);assert.match(html,/id="arena-quick-form"/);assert.match(html,/All · 29/);assert.match(html,/Classic demo · GOLD-001–005/);assert.match(html,/treasury-arena-quick.js/);assert.ok(html.indexOf('id="arena-quick-form"')<html.indexOf('id="broker-session-plan"'));
 const js=readFileSync(new URL('../../public/treasury-arena-quick.js',import.meta.url),'utf8');assert.match(js,/view=summary/);assert.match(js,/action:'start'/);assert.match(js,/connectionId:c.id/);
});
