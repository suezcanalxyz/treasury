import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {renderDashboard} from '../dashboard.js';
import {STRATEGIES} from '../lab/strategy-library.mjs';
import {arenaSummary,createArena} from '../lab/arena.mjs';
const js=readFileSync(new URL('../../public/treasury-library.js',import.meta.url),'utf8');
class E{constructor(tag){this.tag=tag;this.children=[];this.textContent='';this.scrollTop=0;}append(...x){this.children.push(...x)}replaceChildren(){this.children=[]}setAttribute(){}}
function monitor(a,tab){const root=new E('root'),count=new E('count'),context={arena:a,tradeTab:tab,active:()=>a&&!a.stoppedAt,legacy:()=>false,document:{createElement:t=>new E(t)},$:id=>id==='research-trades'?root:count,tr:x=>x,money:n=>'$'+n.toFixed(2),fmt:n=>n.toFixed(2),openStrategy:()=>{}};vm.runInNewContext(js.slice(js.indexOf('function signedMoney'),js.indexOf('function renderSession'))+';renderTrades()',context);return {root,count};}
test('all 29 selected strategies render before any trade or fresh tick, including seven external-data blockers',()=>{
 const a=arenaSummary(createArena({ids:STRATEGIES.map(s=>s.id),capital:100,at:Date.now()}));
 const {root,count}=monitor(a,'strategies'),rows=root.children[0].children[1].children;
 assert.equal(rows.length,29);assert.equal(rows.filter(r=>r.children[0].children[2].textContent==='External data required').length,7);
 assert.equal(rows.filter(r=>r.children[0].children[2].textContent==='Waiting for first fresh quote').length,22);
 assert.ok(rows.every(r=>r.children[1].children[0].textContent==='$0.00'));assert.match(count.textContent,/29 strategies/);
 assert.equal(monitor(a,'open').root.children[0].textContent,'No trades');
});
test('strategy monitor shows total P&L, open trades show unrealized only, closed trades retain realized P&L',()=>{
 const a=arenaSummary(createArena({ids:['TR-01'],capital:100,at:Date.now()}));const r=a.rows[0];r.equity=105;r.realized=2;r.returnPct=5;r.position={side:1};r.recent=[{side:-1,pnl:2,closedAt:123}];r.trades=1;
 assert.equal(monitor(a,'strategies').root.children[0].children[1].children[0].children[1].children[0].textContent,'+$5.00');
 assert.equal(monitor(a,'open').root.children[0].children[2].textContent,'+$3.00');
 assert.equal(monitor(a,'closed').root.children[0].children[2].textContent,'+$2.00');
});
test('default strategy monitor, explicit disjoint P&L and language header grid cells',()=>{
 const h=renderDashboard({});assert.match(h,/id="research-strategies-tab" aria-pressed="true"/);
 const css=readFileSync(new URL('../../public/treasury-dashboard.css',import.meta.url),'utf8');
 assert.match(css,/\.topbar \.top-session-pnl\{grid-area:1\/5\}/);assert.match(css,/\.topbar \.top-actions\{grid-area:1\/6\}/);
 assert.match(css,/\.topbar \.top-session-pnl\{grid-area:2\/4/);assert.match(css,/94px var\(--news-height\) minmax\(0,1fr\)/);
});

test('stopped arena is not rendered in current monitor',()=>{const a=arenaSummary(createArena({ids:['TR-01'],capital:100,at:Date.now()}));a.stoppedAt=new Date().toISOString();for(const tab of ['strategies','open','closed']){const {root,count}=monitor(a,tab);assert.match(count.textContent,/0 strategies · 0 open \/ 0 closed/);assert.match(root.children[0].textContent,/Session offline/);}});
