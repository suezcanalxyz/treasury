import {test} from 'node:test';
import assert from 'node:assert/strict';
import {markedPosition,sessionPositions} from '../paper-pnl.js';
import {portfolioState} from '../paper-ledger.js';
import {renderDashboard} from '../dashboard.js';
import {readFileSync} from 'node:fs';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);
test('open long and short show their own marked PnL from the engine equity',()=>{
 const long=markedPosition({side:'long',entry:3600,ounces:.02},100.2,100,.1,5000);
 near(long.pnl,.1);near(long.mark,3605);
 const short=markedPosition({side:'short',entry:3600,ounces:.02},99.7,100,-.1,5000);
 near(short.pnl,-.2);near(short.mark,3610);
 assert.equal(short.markedAt,5000);
});
test('portfolio open PnL plus realized equals total including idle cash',()=>{
 const p=portfolioState({capital_usd:200,mode:'manual'},[
 {strategy_id:'a',revision:1,allocated_usd:100,paper_state:{equity:100.2,realized:.1,position:{side:'long',entry:3600,ounces:.02,openedAt:1000},lastTick:5000}},
 {strategy_id:'b',revision:1,allocated_usd:50,paper_state:{equity:49.7,realized:-.1,position:{side:'short',entry:3600,ounces:.02,openedAt:2000},lastTick:5000}}
 ]);
 near(p.positions.reduce((n,x)=>n+x.pnl,0)+p.realized,p.equity-200);
 assert.equal(p.positions.length,2);
});
test('older single position snapshots retain PnL; ambiguous multi-position marks stay unavailable',()=>{
 const a={side:'long',entry:3600,ounces:.02,openedAt:1000,strategy_id:'a'};
 const b={...a,strategy_id:'b'};
 const s={equity:100.25,realized:.05,lastTick:5000,positions:[a]};
 near(sessionPositions(s,100)[0].pnl,.2);
 const multi=sessionPositions({...s,positions:[a,b]},100,[{strategy_id:'a',allocated_usd:50,paper_state:{equity:50.1,realized:0,lastTick:6000,position:a}}]);
 assert.equal(multi[0].pnl,null);assert.equal(multi[1].pnl,null);
});
test('wallet cash is in modal, not desk; session capital and live PnL have distinct display fields',()=>{
 const page=renderDashboard({sessions:[{id:'session',capital_usd:125,mode:'manual',paper_state:{equity:124}}]});
 assert.match(page,/id="research-equity">\$124\.00 \/ \$125\.00/);
 assert.match(page,/id="wallet-total-balance"/);
 assert.match(page,/id="research-pnl"/);
 assert.match(page,/id="session-pnl-percent"/);
 assert.ok(page.indexOf('id="mt5-wallet-balance"')>page.indexOf('<dialog id="mt5-connect"'));
 assert.equal((page.match(/id="mt5-wallet-balance"/g)||[]).length,1);
 const js=readFileSync(new URL('../../public/treasury-workspace.js',import.meta.url),'utf8');
 assert.match(js,/signedUsd\(t.pnl\)/);assert.match(js,/pnlDisplay\('session-unrealized',s.unrealized\)/);
 assert.match(js,/Paper · stale marks/);
});
