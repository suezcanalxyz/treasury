export class Ledger {
  constructor(minHolderTokens = 1) {
    this.minHolderTokens = minHolderTokens;
    this.map = new Map();
  }

  ensure(mint) {
    if (!this.map.has(mint)) {
      this.map.set(mint, {
        balances: new Map(),
        solFlow: new Map(),
        summary: {
          events: 0,
          buys: 0,
          sells: 0,
          ledgerNonDev: new Set(),
          seenEvents: new Set(),
          valueUnknownSells: 0,
        },
      });
    }
    return this.map.get(mint);
  }

  static buildEventId({ signature, tsMs, txType, tokenAmount, trader, traderPublicKey }, mint) {
    if (signature) return `sig:${signature}`;
    const ts = tsMs ?? Date.now();
    const amt = Number.isFinite(tokenAmount) ? tokenAmount : "na";
    const owner = traderPublicKey ?? trader ?? "na";
    return `synt:${mint}:${owner}:${txType ?? "unknown"}:${ts}:${amt}`;
  }

  static isValueUnknownSell({ signature, solAmount }, isSell, solQty, tokenQty) {
    if (!isSell) return false;
    const solValue = Number.isFinite(solAmount)
      ? solAmount
      : Number.isFinite(solQty)
        ? solQty
        : null;
    if (solValue === 0 && Number(tokenQty) > 0) {
      return true;
    }
    if (signature) return false;
    return false;
  }

  recordTrade(mint, trader, tokenQty, solQty, isBuy, isSell, metadata = {}, { isDev = false } = {}) {
    const entry = this.ensure(mint);
    const normalizedTrader = trader ?? metadata.traderPublicKey ?? metadata.trader ?? "unknown";
    const eventId = Ledger.buildEventId({ ...metadata, trader: normalizedTrader }, mint);
    if (entry.summary.seenEvents.has(eventId)) return;
    entry.summary.seenEvents.add(eventId);

    const balance = entry.balances.get(normalizedTrader) || 0;
    entry.balances.set(
      normalizedTrader,
      balance + (isBuy ? tokenQty : isSell ? -tokenQty : 0),
    );

    const valueUnknown = Ledger.isValueUnknownSell(metadata, isSell, solQty, tokenQty);
    if (!valueUnknown) {
      const flow = entry.solFlow.get(normalizedTrader) || 0;
      entry.solFlow.set(
        normalizedTrader,
        flow + (isBuy ? solQty : isSell ? -solQty : 0),
      );
    }

    entry.summary.events += 1;
    if (isBuy) entry.summary.buys += 1;
    if (isSell) entry.summary.sells += 1;
    if (!isDev) {
      entry.summary.ledgerNonDev.add(normalizedTrader);
    }
    if (valueUnknown) {
      entry.summary.valueUnknownSells += 1;
    }

    this.map.set(mint, entry);
  }

  getHoldersProxy(mint, devKey) {
    const entry = this.map.get(mint);
    if (!entry) return 0;
    let count = 0;
    for (const [wallet, qty] of entry.balances.entries()) {
      if (wallet === devKey) continue;
      if ((qty ?? 0) > this.minHolderTokens) count += 1;
    }
    return count;
  }

  devBalance(mint, devKey) {
    const entry = this.map.get(mint);
    if (!entry) return 0;
    return entry.balances.get(devKey) ?? 0;
  }

  getSummary(mint) {
    const entry = this.map.get(mint);
    if (!entry) return null;
    return {
      events: entry.summary.events,
      buys: entry.summary.buys,
      sells: entry.summary.sells,
      ledgerNonDev: entry.summary.ledgerNonDev.size,
      valueUnknownSells: entry.summary.valueUnknownSells,
    };
  }

  getBalance(mint, wallet) {
    if (!wallet) return 0;
    const entry = this.map.get(mint);
    if (!entry) return 0;
    return entry.balances.get(wallet) ?? 0;
  }

  getTopHolderShare(mint) {
    const entry = this.map.get(mint);
    if (!entry) return 0;
    let totalPositive = 0;
    let topBalance = 0;
    for (const qty of entry.balances.values()) {
      const positiveQty = Math.max(qty ?? 0, 0);
      totalPositive += positiveQty;
      topBalance = Math.max(topBalance, positiveQty);
    }
    if (totalPositive === 0) return 0;
    return Math.min(topBalance / totalPositive, 1);
  }

  getNetSolFlow(mint) {
    const entry = this.map.get(mint);
    if (!entry) return 0;
    let net = 0;
    for (const flow of entry.solFlow.values()) {
      net += flow ?? 0;
    }
    return net;
  }

  getWalletHoldings(wallet) {
    if (!wallet) return [];
    const holdings = [];
    for (const [mint, entry] of this.map.entries()) {
      const balance = entry.balances.get(wallet) ?? 0;
      if (!Number.isFinite(balance)) continue;
      if (balance !== 0) {
        holdings.push({ mint, balance });
      }
    }
    return holdings;
  }
}
