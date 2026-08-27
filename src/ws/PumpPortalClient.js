import WebSocket from "ws";
import { log } from "../logger.js";
import { parseTs, clamp } from "../utils/time.js";

const TOTAL_SUPPLY = 1_000_000_000;
const TOKEN_SUBSCRIPTION_CHUNK = 50;

const normalizeNumber = (value) => {
  if (value === undefined || value === null || value === "") return null;
  const normalized = Number(value);
  return Number.isFinite(normalized) ? normalized : null;
};

export class PumpPortalClient {
  constructor(url, { onCreate, onTrade }) {
    this.url = url;
    this.onCreate = onCreate;
    this.onTrade = onTrade;
    this.ws = null;
    this.backoff = 1000;
    this.dedup = new Set();
    this.newTokenInterval = null;
    this.pendingTradeMints = new Set();
    this.subscribedTradeMints = new Set();
    this.tradeSubscriptionFlushTimer = null;
  }

  start() {
    if (this.ws) return;
    this.connect();
  }

  connect() {
    if (!this.url) {
      log("ws.error", { error: "missing ws url" });
      return;
    }
    this.ws = new WebSocket(this.url);
    this.ws.on("open", () => {
      log("ws.connect", { url: this.url });
      this.backoff = 1000;
      this.send({ method: "subscribeNewToken" });
      this.scheduleNewTokenHeartbeat();
    });
    this.ws.on("message", (payload) => this.handleMessage(payload));
    this.ws.on("close", () => this.scheduleReconnect());
    this.ws.on("error", (error) => {
      log("ws.error", { error: error?.message });
      this.ws.close();
    });
  }

  scheduleReconnect() {
    this.ws = null;
    this.clearNewTokenHeartbeat();
    const delay = Math.min(this.backoff, 60000);
    setTimeout(() => this.connect(), delay);
    this.backoff *= 1.5;
  }

  send(data) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      log("ws.send", { payload: data });
      this.ws.send(JSON.stringify(data));
    }
  }

  queueTokenTradeSubscription(mint) {
    if (!mint) return;
    if (this.subscribedTradeMints.has(mint)) return;
    if (this.pendingTradeMints.has(mint)) return;
    this.pendingTradeMints.add(mint);
    this.scheduleTradeSubscriptionFlush();
  }

  subscribeTokenTrades(mints = []) {
    for (const mint of mints) {
      this.queueTokenTradeSubscription(mint);
    }
  }

  scheduleTradeSubscriptionFlush() {
    if (this.tradeSubscriptionFlushTimer) return;
    this.tradeSubscriptionFlushTimer = setTimeout(() => {
      this.flushPendingTokenTradeSubs();
    }, 250);
  }

  flushPendingTokenTradeSubs() {
    if (this.tradeSubscriptionFlushTimer) {
      clearTimeout(this.tradeSubscriptionFlushTimer);
      this.tradeSubscriptionFlushTimer = null;
    }
    const pending = Array.from(this.pendingTradeMints);
    if (!pending.length) return;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      pending.forEach((mint) => this.pendingTradeMints.add(mint));
      this.scheduleTradeSubscriptionFlush();
      return;
    }
    this.pendingTradeMints.clear();
    for (let i = 0; i < pending.length; i += TOKEN_SUBSCRIPTION_CHUNK) {
      const chunk = pending.slice(i, i + TOKEN_SUBSCRIPTION_CHUNK);
      if (!chunk.length) continue;
      this.send({ method: "subscribeTokenTrade", keys: chunk });
      chunk.forEach((mint) => this.subscribedTradeMints.add(mint));
      log("ws.subscribeTokenTrade", {
        count: chunk.length,
        sampleMint: chunk[0],
      });
    }
  }

  unsubscribeTokenTrades(mints = []) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const toUnsubscribe = mints.filter((mint) => this.subscribedTradeMints.has(mint));
    if (!toUnsubscribe.length) return;
    for (let i = 0; i < toUnsubscribe.length; i += TOKEN_SUBSCRIPTION_CHUNK) {
      const chunk = toUnsubscribe.slice(i, i + TOKEN_SUBSCRIPTION_CHUNK);
      this.send({ method: "unsubscribeTokenTrade", keys: chunk });
      chunk.forEach((mint) => this.subscribedTradeMints.delete(mint));
      chunk.forEach((mint) => this.pendingTradeMints.delete(mint));
      log("ws.unsubscribeTokenTrade", {
        count: chunk.length,
        sampleMint: chunk[0],
      });
    }
  }

  isSubscribedToToken(mint) {
    return this.subscribedTradeMints.has(mint);
  }

  scheduleNewTokenHeartbeat() {
    this.clearNewTokenHeartbeat();
    this.newTokenInterval = setInterval(() => {
      this.send({ method: "subscribeNewToken" });
    }, 30000);
  }

  clearNewTokenHeartbeat() {
    if (this.newTokenInterval) {
      clearInterval(this.newTokenInterval);
      this.newTokenInterval = null;
    }
  }

  handleMessage(payload) {
    try {
      const msg = JSON.parse(payload.toString());
      log("ws.message.raw", { payload: msg });
      const normalized = this.normalizeWsEvent(msg);
      if (!normalized) return;
      const signature = normalized.signature;
      if (signature) {
        if (this.dedup.has(signature)) return;
        this.dedup.add(signature);
      }
      log("ws.message.inbound", {
        ts: msg.timestamp,
        signature,
        mint: normalized.mint,
        txType: normalized.txType,
        trader: normalized.traderPublicKey,
        pool: normalized.pool,
      });
      if (normalized.txType === "create") {
        this.queueTokenTradeSubscription(normalized.mint);
        this.onCreate?.(normalized);
      } else if (["buy", "sell"].includes(normalized.txType)) {
        this.onTrade?.(normalized);
      }
    } catch (error) {
      log("ws.message.error", { error: error?.message ?? error });
    }
  }

  getWsNumber(payload, keys = []) {
    if (!payload || !keys.length) return null;
    for (const key of keys) {
      const value = payload[key];
      if (value !== undefined && value !== null && value !== "") {
        const normalized = normalizeNumber(value);
        if (Number.isFinite(normalized)) return normalized;
      }
    }
    return null;
  }

  normalizeWsEvent(msg) {
    const payload = msg?.data ?? msg?.payload ?? msg;
    if (!payload) return null;
    const mint =
      payload?.mint ??
      payload?.mint_address ??
      payload?.tokenMint ??
      payload?.token ??
      payload?.address ??
      null;
    if (!mint) return null;
    const rawTs =
      payload?.timestamp ??
      payload?.ts ??
      payload?.time ??
      msg?.timestamp ??
      Date.now();
    const tsMs = parseTs(rawTs);
    const txType = String(
      payload?.txType ?? payload?.type ?? payload?.event ?? "unknown",
    ).toLowerCase();
    const solAmount = this.getWsNumber(payload, [
      "solAmount",
      "sol_amount",
      "amountSol",
      "amount_sol",
      "sol",
    ]);
    const marketCapSol = this.getWsNumber(payload, [
      "marketCapSol",
      "market_cap_sol",
      "market_cap",
    ]);
    const vTokensInBondingCurve = this.getWsNumber(payload, [
      "vTokensInBondingCurve",
      "v_tokens_in_bonding_curve",
      "vTokens",
      "v_tokens",
      "virtualTokens",
    ]);
    const vSolInBondingCurve = this.getWsNumber(payload, [
      "vSolInBondingCurve",
      "v_sol_in_bonding_curve",
      "vSol",
      "v_sol",
      "virtualSol",
    ]);
    const rawCurve = this.getWsNumber(payload, [
      "curvePercentage",
      "curve_percentage",
      "curvePct",
      "curve_pct",
    ]);
    const curveFromTokens =
      Number.isFinite(vTokensInBondingCurve)
        ? clamp(
            ((TOTAL_SUPPLY - vTokensInBondingCurve) / TOTAL_SUPPLY) * 100,
            0,
            100,
          )
        : null;
    const curvePercentage = Number.isFinite(rawCurve)
      ? clamp(rawCurve, 0, 100)
      : curveFromTokens;
    const traderPublicKey =
      payload?.traderPublicKey ?? payload?.trader_public_key ?? payload?.trader ?? null;
    return {
      mint,
      txType,
      tsMs,
      solAmount,
      marketCapSol,
      vSolInBondingCurve,
      vTokensInBondingCurve,
      curvePercentage,
      pool: payload?.pool ?? payload?.pool_name ?? null,
      bondingCurveKey: payload?.bondingCurveKey ?? null,
      signature: payload?.signature ?? null,
      traderPublicKey,
      traderId:
        payload?.traderId ??
        payload?.trader ??
        payload?.owner ??
        payload?.signature ??
        null,
      data: payload,
    };
  }
}
