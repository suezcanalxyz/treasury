export class GrowthTracker {
  constructor() {
    this.states = new Map();
  }

  ensure(mint) {
    if (!this.states.has(mint)) {
      this.states.set(mint, {
        lastMarketCap: null,
        lastCurve: null,
        peakMarketCap: null,
        peakCurve: null,
        lastUpdatedAt: null,
      });
    }
    return this.states.get(mint);
  }

  update(mint, metrics) {
    const state = this.ensure(mint);
    if (!metrics) {
      return {
        mcapSlope: 0,
        curveSlope: 0,
        drawdown: 0,
        peakMarketCap: state.peakMarketCap,
        peakCurve: state.peakCurve,
        lastUpdatedAt: state.lastUpdatedAt,
      };
    }
    const marketCap =
      typeof metrics.marketCap === "number" && Number.isFinite(metrics.marketCap)
        ? metrics.marketCap
        : null;
    const curve =
      typeof metrics.lastCurve === "number" && Number.isFinite(metrics.lastCurve)
        ? metrics.lastCurve
        : null;

    if (marketCap !== null) {
      state.peakMarketCap =
        state.peakMarketCap === null ? marketCap : Math.max(state.peakMarketCap, marketCap);
    }
    if (curve !== null) {
      state.peakCurve = state.peakCurve === null ? curve : Math.max(state.peakCurve, curve);
    }

    const mcapSlope =
      state.lastMarketCap !== null && marketCap !== null ? marketCap - state.lastMarketCap : 0;
    const curveSlope = state.lastCurve !== null && curve !== null ? curve - state.lastCurve : 0;

    state.lastMarketCap = marketCap ?? state.lastMarketCap;
    state.lastCurve = curve ?? state.lastCurve;
    state.lastUpdatedAt = Date.now();

    const currentMarketCap = marketCap ?? state.lastMarketCap;
    const drawdown =
      state.peakMarketCap && currentMarketCap !== null
        ? (state.peakMarketCap - currentMarketCap) / state.peakMarketCap
        : 0;

    return {
      mcapSlope,
      curveSlope,
      drawdown,
      peakMarketCap: state.peakMarketCap,
      peakCurve: state.peakCurve,
      lastUpdatedAt: state.lastUpdatedAt,
    };
  }
}
