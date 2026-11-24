const MAX_TICK_AGE_MS = 60_000;
const LOT_OUNCES = 100;

function average(values, period) {
  return values.slice(-period).reduce((sum, price) => sum + price, 0) / period;
}

export function advancePaper(previous, settings, capital, tick, now = Date.now(), { mutable = false } = {}) {
  const initial = previous ?? {
    closes: [], realized: 0, peak: capital, tradeCount: 0, trades: [],
  };
  const state = mutable ? initial : structuredClone(initial);
  const { at, bid, ask, symbol } = tick;
  if (now - at > MAX_TICK_AGE_MS || at > now + 5000 || at <= (state.lastTick ?? 0)
    || (state.symbol && state.symbol !== symbol)) return state;

  const bucket = Math.floor(at / (settings.timeframe * 60_000));
  const mid = (bid + ask) / 2;
  const newBar = state.bucket != null && bucket > state.bucket;
  if (newBar) {
    state.closes = bucket === state.bucket + 1
      ? [...state.closes, state.close].slice(-(settings.slowPeriod + 1)) : [];
  }
  Object.assign(state, { lastTick: at, symbol, bucket, close: mid });
  const { closes, position } = state;
  const ready = newBar && closes.length > settings.slowPeriod;
  const spreadOk = ask - bid <= settings.maxSpreadUsd;
  const up = ready && average(closes, settings.fastPeriod) > average(closes, settings.slowPeriod);
  const prior = ready && average(closes.slice(0, -1), settings.fastPeriod) > average(closes.slice(0, -1), settings.slowPeriod);
  const rules = settings.rules || {};
  const priceAtEntry = position?.entry ?? mid;
  const stopDistance = rules.stopMode==='percent' ? priceAtEntry * Number(rules.stopValue)/100 : Number(rules.stopValue ?? settings.stopUsd);
  const targetDistance = rules.targetMode==='percent' ? priceAtEntry * Number(rules.targetValue)/100 : Number(rules.targetValue ?? settings.targetUsd);
  const utcHHMM = new Date(at).toISOString().slice(11,16);
  const start = rules.tradeWindowStart || '00:00';
  const end = rules.tradeWindowEnd || '23:59';
  const withinWindow = start<=end ? utcHHMM>=start && utcHHMM<=end : utcHHMM>=start || utcHHMM<=end;
  const entryEnabled = (rules.entryCondition||'ma_crossover')==='ma_crossover';
  const exitPrice = position && (position.side === 'long' ? bid - settings.maxSlippageUsd : ask + settings.maxSlippageUsd);
  const move = position ? (exitPrice - position.entry) * (position.side === 'long' ? 1 : -1) : 0;
  state.equity = capital + state.realized + (position ? move * position.ounces : 0);
  state.peak = Math.max(state.peak, state.equity);
  if (100 * (state.peak - state.equity) / state.peak >= settings.maxDrawdownPct) state.halted = true;

  if (position) {
    const reason = state.halted ? 'drawdown'
      : move <= -stopDistance ? 'stop'
      : move >= targetDistance ? 'target'
      : ready && up !== prior && up !== (position.side === 'long') ? 'reverse' : null;
    if (reason) {
      const pnl = move * position.ounces;
      state.realized += pnl;
      state.position = null;
      state.lastExit = at;
      state.tradeCount += 1;
      state.trades = [{ ...position, exit: exitPrice, closedAt: at, pnl, reason }, ...state.trades].slice(0, 100);
    }
    return state;
  }

  const cooldownOk = !state.lastExit || at - state.lastExit >= settings.cooldownMinutes * 60_000;
  if (!state.halted && entryEnabled && withinWindow && ready && up !== prior && spreadOk && cooldownOk) {
    const riskBudget = Math.max(0, state.equity) * settings.riskPct / 100;
    const riskOunces = riskBudget / (stopDistance + settings.maxSlippageUsd);
    const affordableOunces = Math.max(0, state.equity) / (ask + settings.maxSlippageUsd);
    const ounces = Math.floor(Math.min(riskOunces, affordableOunces, settings.maxLots * LOT_OUNCES)*1000+1e-9)/1000;
    if (ounces >= 0.001) {
      state.position = {
        side: up ? 'long' : 'short', ounces,
        entry: up ? ask + settings.maxSlippageUsd : bid - settings.maxSlippageUsd,
        openedAt: at,
      };
      state.equity -= (ask - bid + 2 * settings.maxSlippageUsd) * ounces;
    }
  }
  return state;
}
