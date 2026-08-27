export class DevSellTracker {
  constructor(options = {}) {
    const {
      absorptionWindowMs,
      absorbWindowMs,
      minBuyers,
      minDistinctBuyers,
      minTokenShare,
      minAbsorbPct,
      velocityBuyRatePerSec = 1.2,
      velocityUniqueRatePerSec = 0.6,
    } = options;
    const normalizedAbsorption = Number(absorptionWindowMs ?? absorbWindowMs ?? 6000);
    const normalizedMinBuyers = Number(minBuyers ?? minDistinctBuyers ?? 3);
    const normalizedMinTokenShare = Number(minTokenShare ?? minAbsorbPct ?? 0.25);
    this.map = new Map();
    this.absorptionWindowMs = Number.isFinite(normalizedAbsorption) ? normalizedAbsorption : 6000;
    this.minBuyers = Number.isFinite(normalizedMinBuyers) && normalizedMinBuyers > 0 ? normalizedMinBuyers : 3;
    this.minTokenShare = Number.isFinite(normalizedMinTokenShare) ? normalizedMinTokenShare : 0.25;
    this.velocityBuyRatePerSec = Number(velocityBuyRatePerSec);
    this.velocityUniqueRatePerSec = Number(velocityUniqueRatePerSec);
  }

  ensure(mint) {
    if (!this.map.has(mint)) {
      this.map.set(mint, {
        lastSellAt: null,
        lastSellTok: 0,
        buyers: new Set(),
        tokenBuys: 0,
        buyEvents: 0,
        absorbed: false,
      });
    }
    return this.map.get(mint);
  }

  recordDevSell(mint, tokenQty, ts) {
    const entry = this.ensure(mint);
    entry.lastSellAt = ts;
    entry.lastSellTok = tokenQty;
    entry.buyers.clear();
    entry.tokenBuys = 0;
    entry.buyEvents = 0;
    entry.absorbed = false;
  }

  recordBuy(mint, trader, tokenQty, ts) {
    const entry = this.ensure(mint);
    if (!entry.lastSellAt) return;
    if (ts - entry.lastSellAt > this.absorptionWindowMs) return;
    if (trader === null) return;
    entry.buyers.add(trader);
    entry.tokenBuys += tokenQty;
    entry.buyEvents += 1;
    if (entry.buyers.size >= this.minBuyers && entry.tokenBuys >= this.minTokenShare * entry.lastSellTok) {
      entry.absorbed = true;
      return;
    }
    if (entry.absorbed) return;
    const elapsedMs = Math.max(ts - entry.lastSellAt, 1);
    const elapsedSec = elapsedMs / 1000;
    const buysPerSec = entry.buyEvents / elapsedSec;
    const uniquePerSec = entry.buyers.size / elapsedSec;
    const meetsVelocity =
      buysPerSec >= this.velocityBuyRatePerSec && uniquePerSec >= this.velocityUniqueRatePerSec;
    if (entry.buyers.size >= this.minBuyers && meetsVelocity) {
      entry.absorbed = true;
    }
  }

  getState(mint) {
    return this.map.get(mint) ?? { absorbed: false };
  }
}
