const clamp = (value, min, max) => {
  if (value === null || value === undefined) return null;
  return Math.min(Math.max(value, min), max);
};

export class MetricsWindow {
  constructor(windowMs, totalSupply) {
    this.windowMs = windowMs;
    this.totalSupply = totalSupply;
    this.events = [];
    this.samples = [];
    this.lastKnownCurve = null;
  }

  record(event) {
    const now = Number.isFinite(event.tsMs) ? event.tsMs : Date.now();
    this.events = this.events.filter((entry) => entry.tsMs >= now - this.windowMs);
    const payloadCurve = clamp(
      event.curvePct ?? event.curvePercentage,
      0,
      100,
    );
    const tokensValue = event.vTokensInBondingCurve ?? event.vTokens ?? event.tokensInPool ?? null;
    const computedCurve =
      tokensValue != null
        ? clamp(((this.totalSupply - tokensValue) / this.totalSupply) * 100, 0, 100)
        : null;
    const curvePct = payloadCurve ?? computedCurve;
    const normalizedCurve =
      curvePct !== null && curvePct !== undefined ? curvePct : this.lastKnownCurve;
    if (curvePct !== null && curvePct !== undefined) {
      this.lastKnownCurve = curvePct;
    }
    this.events.push({ ...event, curvePct: normalizedCurve, tsMs: now });
    this.samples = this.samples.filter((s) => s.tsMs >= now - 3000);
    this.samples.push({ tsMs: now, curvePct: normalizedCurve, marketCap: event.marketCapSol });
  }

  gradient() {
    if (this.samples.length < 2) return { mcapSlope: 0, curveSlope: 0, durationMs: 0 };
    const first = this.samples[0];
    const last = this.samples[this.samples.length - 1];
    const durationMs = Math.max(last.tsMs - first.tsMs, 1);
    const deltaMarketCap = (last.marketCap ?? 0) - (first.marketCap ?? 0);
    const deltaCurve = (last.curvePct ?? 0) - (first.curvePct ?? 0);
    return {
      mcapSlope: deltaMarketCap / durationMs,
      curveSlope: deltaCurve / durationMs,
      durationMs,
    };
  }

  metrics(devKey) {
    const first = this.events[0];
    const last = this.events[this.events.length - 1];
    const totalEvents = this.events.length;
    const unique = new Set();
    const uniqueNonDev = new Set();
    for (const event of this.events) {
      if (event.traderPublicKey) unique.add(event.traderPublicKey);
      if (event.traderPublicKey && event.traderPublicKey !== devKey) uniqueNonDev.add(event.traderPublicKey);
    }
    const deltaMcap =
      last && first && last.marketCapSol != null && first.marketCapSol != null
        ? last.marketCapSol - first.marketCapSol
        : null;
    const deltaCurve =
      last && first && last.curvePct != null && first.curvePct != null
        ? last.curvePct - first.curvePct
        : null;
    return {
      events: totalEvents,
      uniqueNonDev: uniqueNonDev.size,
      deltaMcap,
      deltaCurve,
      lastTradeAt: last?.tsMs ?? null,
      lastCurve: last?.curvePct ?? null,
      marketCap: last?.marketCapSol ?? null,
      gradient: this.gradient(),
    };
  }
}

export class MetricsAggregator {
  constructor(totalSupply) {
    this.totalSupply = totalSupply;
    this.map = new Map();
  }

  ensure(mint) {
    if (!this.map.has(mint)) {
      this.map.set(mint, {
        micro: new MetricsWindow(8000, this.totalSupply),
        watch: new MetricsWindow(25000, this.totalSupply),
      });
    }
    return this.map.get(mint);
  }

  record(mint, event) {
    const state = this.ensure(mint);
    state.micro.record(event);
    state.watch.record(event);
  }

  getMetrics(mint, devKey) {
    const state = this.map.get(mint);
    if (!state) return { micro: null, watch: null };
    return {
      micro: state.micro.metrics(devKey),
      watch: state.watch.metrics(devKey),
    };
  }
}
