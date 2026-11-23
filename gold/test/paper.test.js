import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advancePaper } from '../paper.js';

const settings = {
  timeframe: 1, fastPeriod: 2, slowPeriod: 3, riskPct: 1, maxDrawdownPct: 5,
  stopUsd: 2, targetUsd: 4, maxSpreadUsd: 0.5, maxSlippageUsd: 0.05,
  maxLots: 0.1, cooldownMinutes: 2,
};
const capital = 25_000;
const start = 1_800_000_000_000;
const tick = (minute, mid) => ({
  at: start + minute * 60_000, symbol: 'XAUUSD', bid: mid - 0.1, ask: mid + 0.1,
});
const apply = (state, quote, now = quote.at) => advancePaper(state, settings, capital, quote, now);

function cross() {
  return [2010, 2008, 2006, 2015, 2016].reduce((state, mid, minute) =>
    apply(state, tick(minute, mid)), null);
}

test('simulates entry and target with spread and slippage', () => {
  const entered = cross();
  assert.equal(entered.position.side, 'long');
  assert.equal(entered.position.ounces, 10);
  const exited = apply(entered, tick(5, 2022));
  assert.equal(exited.position, null);
  assert.equal(exited.trades[0].reason, 'target');
  assert.ok(Math.abs(exited.realized - 57) < 1e-8);
  assert.equal(entered.tradeCount, 0);
});

test('ignores stale, duplicate and different-symbol quotes', () => {
  const entered = cross();
  const next = tick(5, 2022);
  assert.deepEqual(apply(entered, next, next.at + 61_000), entered);
  assert.deepEqual(apply(entered, tick(4, 2022)), entered);
  assert.deepEqual(apply(entered, { ...next, symbol: 'OTHER' }), entered);
});

test('enforces drawdown and closes at the first observed gap price', () => {
  const entered = cross();
  const halted = apply(entered, tick(5, 1800));
  assert.equal(halted.halted, true);
  assert.equal(halted.trades[0].reason, 'drawdown');
  assert.equal(halted.position, null);
  assert.equal(apply(halted, tick(6, 2100)).position, null);
});
