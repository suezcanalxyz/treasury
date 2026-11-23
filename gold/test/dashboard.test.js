import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderDashboard } from '../dashboard.js';

test('renders demo control room without inventing quotes or strategy performance', () => {
 const page=renderDashboard({});
 assert.match(page,/gold-chart/);
 assert.match(page,/Storico quotazioni non ancora disponibile/);
 assert.match(page,/Live · Bloccato/);
 assert.match(page,/Nessuna ancora validata/);
 assert.doesNotMatch(page,/\$0\.00/);
});

test('escapes all untrusted strategy names', () => {
 const page=renderDashboard({strategies:[{strategy_id:'test',title:'<img src=x onerror=alert(1)>',revision:1}],selected:{strategy_id:'test',title:'<script>alert(1)<\/script>',revision:1}});
 assert.doesNotMatch(page,/<img src=x onerror/);
 assert.doesNotMatch(page,/<script>alert/);
 assert.match(page,/&lt;script&gt;/);
});

test('ranks only strategies with at least 10 closed trades', () => {
 const strategy={strategy_id:'11111111-1111-4111-8111-111111111111',revision:1,title:'Test Strategy'};
 const session={strategy_id:strategy.strategy_id,revision:1,stopped_at:'2026-11-22T00:00:00Z',capital_usd:10000,paper_state:{realized:200,peak:10300,equity:10200,trades:Array.from({length:10},(_,i)=>({pnl:i<6?50:-25}))}};
 const page=renderDashboard({strategies:[strategy],sessions:[session]});
 assert.match(page,/Test Strategy/);
 assert.match(page,/10 trade chiusi/);
 assert.match(page,/100/);
});

test('includes actual quote data without exposing credentials', () => {
 const page=renderDashboard({quote:{bid:2100,ask:2101,tick_at:'2026-11-23T18:00:00Z'},ticks:[{bid:2099,ask:2100,tick_at:'2026-11-23T17:59:00Z'}]});
 assert.match(page,/2100/);
 assert.match(page,/chart-dataset/);
 assert.doesNotMatch(page,/TREASURY_DATABASE_URL/);
});
