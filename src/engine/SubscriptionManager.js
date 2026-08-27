import { log } from "../logger.js";

const DEFAULT_TRACKING = {
  maxActiveMints: 60,
  subscribeBatchSize: 10,
  subscribeTickMs: 250,
  inactiveUnsubscribeMs: 9_000,
  maxSubscribePerSecond: 25,
};

const ONE_SECOND = 1000;

export class SubscriptionManager {
  constructor({ client, store, config = {} }) {
    this.client = client;
    this.store = store;
    this.config = { ...DEFAULT_TRACKING, ...config };
    this.activeMints = new Map();
    this.subscribeQueue = [];
    this.queueSet = new Set();
    this.subscribed = new Set();
    this.pending = new Set();
    this.subscribeTimestamps = [];
    this.subscribeTimer = null;
    this.pruneTimer = null;
  }

  start() {
    this.scheduleSubscribeFlush();
    this.schedulePrune();
  }

  stop() {
    if (this.subscribeTimer) {
      clearTimeout(this.subscribeTimer);
      this.subscribeTimer = null;
    }
    if (this.pruneTimer) {
      clearInterval(this.pruneTimer);
      this.pruneTimer = null;
    }
  }

  enqueue(mint) {
    if (!mint) return;
    if (this.subscribed.has(mint) || this.pending.has(mint) || this.queueSet.has(mint)) return;
    this.queueSet.add(mint);
    this.subscribeQueue.push(mint);
  }

  touch(mint, lastTradeAt, pool) {
    const entry = this.activeMints.get(mint);
    if (!entry) return;
    if (Number.isFinite(lastTradeAt)) {
      entry.lastTradeAt = Math.max(entry.lastTradeAt ?? 0, lastTradeAt);
    }
    if (pool) {
      entry.pool = pool;
    }
  }

  forceUnsubscribe(mint) {
    if (!mint) return;
    if (!this.subscribed.has(mint)) {
      this.pending.delete(mint);
      this.activeMints.delete(mint);
      this.queueSet.delete(mint);
      return;
    }
    this.unsubscribeBatch([mint]);
  }

  scheduleSubscribeFlush() {
    if (this.subscribeTimer) return;
    this.subscribeTimer = setTimeout(() => {
      this.subscribeTimer = null;
      this.flushSubscriptions();
    }, this.config.subscribeTickMs);
  }

  schedulePrune() {
    if (this.pruneTimer) return;
    this.pruneTimer = setInterval(() => this.pruneInactive(), this.config.subscribeTickMs);
  }

  flushSubscriptions() {
    const now = Date.now();
    this.cleanupRate(now);
    const slots = Math.max(this.config.maxActiveMints - this.activeMints.size, 0);
    if (slots <= 0 || !this.subscribeQueue.length) {
      this.scheduleSubscribeFlush();
      return;
    }
    const availableRate = Math.max(this.config.maxSubscribePerSecond - this.subscribeTimestamps.length, 0);
    if (availableRate <= 0) {
      this.scheduleSubscribeFlush();
      return;
    }
    const batchLimit = Math.min(
      this.config.subscribeBatchSize,
      slots,
      availableRate,
      this.subscribeQueue.length,
    );
    const batch = [];
    while (batch.length < batchLimit && this.subscribeQueue.length) {
      const mint = this.subscribeQueue.shift();
      this.queueSet.delete(mint);
      if (this.subscribed.has(mint) || this.pending.has(mint)) continue;
      batch.push(mint);
      this.pending.add(mint);
    }
    if (batch.length) {
      this.client.subscribeTokenTrades(batch);
      const tokenNow = Date.now();
      const store = this.store;
      batch.forEach((mint) => {
        this.subscribed.add(mint);
        this.pending.delete(mint);
        const token = store.get(mint);
        this.activeMints.set(mint, {
          lastTradeAt: token?.lastActivityAt ?? token?.observeStart ?? tokenNow,
          pool: token?.pool ?? null,
          state: token?.state ?? null,
          subscribedAt: tokenNow,
        });
      });
      this.subscribeTimestamps.push(tokenNow);
      log("subscription.batch", { count: batch.length, first: batch[0] });
    }
    this.scheduleSubscribeFlush();
  }

  pruneInactive() {
    const now = Date.now();
    const cutoff = now - this.config.inactiveUnsubscribeMs;
    const toUnsubscribe = [];
    for (const [mint, info] of this.activeMints) {
      const token = this.store.get(mint);
      if (!token) continue;
      if (token.position && !token.position.exiting) continue;
      const lastTrade = token.lastActivityAt ?? info.lastTradeAt;
      if (!lastTrade) continue;
      if (lastTrade <= cutoff) {
        toUnsubscribe.push(mint);
      }
    }
    if (toUnsubscribe.length) {
      this.unsubscribeBatch(toUnsubscribe);
    }
  }

  unsubscribeBatch(mints) {
    if (!this.client || !mints.length) return;
    const toRemove = mints.filter((mint) => this.subscribed.has(mint));
    if (!toRemove.length) {
      mints.forEach((mint) => {
        this.pending.delete(mint);
        this.queueSet.delete(mint);
        this.activeMints.delete(mint);
      });
      return;
    }
    this.client.unsubscribeTokenTrades(toRemove);
    toRemove.forEach((mint) => {
      this.subscribed.delete(mint);
      this.pending.delete(mint);
      this.activeMints.delete(mint);
    });
  }

  cleanupRate(now) {
    while (this.subscribeTimestamps.length && this.subscribeTimestamps[0] <= now - ONE_SECOND) {
      this.subscribeTimestamps.shift();
    }
  }
}
