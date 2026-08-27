import config from "../config.js";
import { log } from "../logger.js";
import { PumpPortalClient } from "../ws/PumpPortalClient.js";
import { TokenStore } from "../engine/TokenStore.js";
import { Ledger } from "../engine/Ledger.js";
import { MetricsAggregator } from "../engine/Metrics.js";
import { GrowthTracker } from "../engine/Growth.js";
import { DevSellTracker } from "../engine/DevSell.js";
import { Wallet } from "../trading/Wallet.js";
import { PumpPortalTrader } from "../trading/PumpPortalTrader.js";
import * as DecisionEngine from "../decision/DecisionEngine.js";
import { DecisionConfig } from "../decision/DecisionConfig.js";
import { SolPriceTracker } from "../utils/SolPriceTracker.js";
import { SubscriptionManager } from "./SubscriptionManager.js";
import { logPositionHistory } from "../loggers/PositionCsvLogger.js";
import { logSessionEntry, logSessionStatus } from "../loggers/EntryStatusLogger.js";
import { logWalletMovement } from "../loggers/WalletMovementLogger.js";
import {
  logWalletSessionEntry,
  logWalletSessionMovement,
  logWalletSessionStatus,
} from "../loggers/WalletSessionLogger.js";

const totalSupply = config.growth.totalSupply;

const clampPercent = (value) => {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(Math.max(n, 0), 100);
};


const classifyTradeSide = (payload) => {
  const type = String(payload.txType ?? "").trim().toLowerCase();
  if (type === "buy") return "buy";
  if (type === "sell") return "sell";
  if (type === "create") return "buy";
  return "unknown";
};

const normalizePoolName = (pool) => {
  const value = String(pool ?? "").trim().toLowerCase();
  return value || null;
};

const extractTokenName = (payload) =>
  payload?.data?.name ??
  payload?.name ??
  payload?.symbol ??
  payload?.tokenName ??
  payload?.token?.name ??
  null;

const computeCurveFromTokens = (tokens) => {
  if (tokens === null || tokens === undefined || !Number.isFinite(tokens)) return null;
  return clampPercent(((totalSupply - tokens) / totalSupply) * 100);
};

export class SignalEngine {
  constructor() {
    this.store = new TokenStore();
    this.droppedMints = new Set();
    this.ledger = new Ledger(1);
    this.metrics = new MetricsAggregator(totalSupply);
    this.growth = new GrowthTracker();
    this.pendingEntryMints = new Set();
    this.lastPositionLogAt = 0;
    this.positionLogThrottleMs = 10_000;
    const entryConfig = config.decision.entry ?? {};
    this.entryPendingTimeoutMs = Number(entryConfig.pendingTimeoutMs ?? 20_000);
    this.entryCooldownAfterExitMs = Number(entryConfig.cooldownAfterExitMs ?? 600_000);
    const devSellConfig = config.decision.devSell ?? {};
    const gateEarlySell = config.decision.gates.earlySell ?? {};
    const minAbsorbPct = clampPercent(
      gateEarlySell.devSellMinAbsorbPct ?? devSellConfig.minTokenSharePct ?? 15,
    ) ?? 15;
    this.devSell = new DevSellTracker({
      absorptionWindowMs:
        Number(gateEarlySell.devSellAbsorbWindowMs ?? gateEarlySell.devSellWindowMs ?? 6000),
      minBuyers: Number(gateEarlySell.devSellMinDistinctBuyers ?? devSellConfig.minBuyers ?? 3),
      minTokenShare: minAbsorbPct / 100,
      velocityBuyRatePerSec: devSellConfig.velocityBuyRatePerSec ?? 1.2,
      velocityUniqueRatePerSec: devSellConfig.velocityUniqueRatePerSec ?? 0.6,
    });
    this.solPriceTracker = new SolPriceTracker();
    this.wallet = new Wallet(config.wallet.keypairPath);
    this.walletPublicKey = this.wallet.getPublicKey();
    this.trader = new PumpPortalTrader(this.wallet);
    const exitConfig = (config.decision?.exit) ?? {};
    this.allowReentryAfterExit = Boolean(exitConfig.allowReentryAfterExit);
    this.client = new PumpPortalClient(config.pumpPortal.wsUrl, {
      onCreate: (data) => this.handleCreate(data),
      onTrade: (data) => this.handleTrade(data),
    });
    this.subscriptionManager = new SubscriptionManager({
      client: this.client,
      store: this.store,
      config: config.tracking,
    });
    this.lastEventAt = Date.now();
    this.idleThreshold = config.signal.idleThresholdMs;
    this.inactivityThreshold = config.signal.inactivityThresholdMs ?? 4000;
    this.inactiveCleanupTimer = null;
    this.entryReadyLock = null;
    this.startIdleLogger();
    this.startInactiveCleanup();
  }

  startIdleLogger() {
    this.idleTimer = setInterval(() => {
      const delta = Date.now() - this.lastEventAt;
      if (delta > this.idleThreshold) {
        log("pumpportal.idle", { idleMs: delta });
      }
    }, Math.min(this.idleThreshold, 5000));
  }

  startInactiveCleanup() {
    this.clearInactiveCleanup();
    this.inactiveCleanupTimer = setInterval(() => this.purgeInactiveTokens(), 2000);
  }

  clearInactiveCleanup() {
    if (this.inactiveCleanupTimer) {
      clearInterval(this.inactiveCleanupTimer);
      this.inactiveCleanupTimer = null;
    }
  }

  bumpActivity(tsMs) {
    this.lastEventAt = tsMs || Date.now();
  }

  start() {
    this.solPriceTracker.start();
    this.client.start();
    this.subscriptionManager.start();
  }

  getCurrentSolPriceUsd() {
    const tracked = this.solPriceTracker?.currentPrice;
    if (Number.isFinite(tracked) && tracked > 0) return tracked;
    return config.signal.solPriceUsd ?? 137;
  }

  getMarketCapThresholds() {
    const solPrice = this.getCurrentSolPriceUsd();
    const discardUsd = config.signal.marketCapDiscardUsd ?? 20_000_000;
    const entryMinUsd =
      config.signal.marketCapEntryMinUsd ??
      (config.signal.minMarketCapSol ?? 35) * solPrice;
    const entryMaxUsd =
      config.signal.marketCapEntryMaxUsd ??
      (config.signal.maxMarketCapSol ?? 60) * solPrice;
    return {
      solPrice,
      discardUsd,
      entryMinUsd,
      entryMaxUsd,
      entryMinSol: entryMinUsd / solPrice,
      entryMaxSol: entryMaxUsd / solPrice,
    };
  }

  handleCreate(payload) {
    const token = this.store.ensure(payload.mint, payload);
    token.observeStart = payload.tsMs;
    token.lastActivityAt = payload.tsMs;
    token.devKey = payload.traderPublicKey;
    token.initialBuy = payload.initialBuy ?? 0;
    const payloadName = extractTokenName(payload);
    if (payloadName) token.name = payloadName;
    const pool = normalizePoolName(payload.pool);
    if (pool) token.pool = pool;
    const thresholds = this.getMarketCapThresholds();
    const initialMarketCap = Number.isFinite(payload.marketCapSol) ? payload.marketCapSol : null;
    const initialMarketCapUsd = initialMarketCap !== null ? initialMarketCap * thresholds.solPrice : null;
    const createCapLimit = Number(config.signal.maxCreateMarketCapSol ?? config.signal.maxMarketCapSol ?? 100);
    if (
      Number.isFinite(initialMarketCap) &&
      Number.isFinite(createCapLimit) &&
      initialMarketCap > createCapLimit
    ) {
      this.dropToken(token, "initial_marketcap_above_create_limit", {
        marketCapSol: initialMarketCap,
        limitSol: createCapLimit,
      });
      return;
    }
    if (initialMarketCapUsd !== null) {
      if (initialMarketCapUsd > thresholds.discardUsd) {
        this.dropToken(token, "initial_marketcap_above_discard", {
          marketCap: initialMarketCap,
          marketCapUsd: initialMarketCapUsd,
        });
        return;
      }
      if (Number.isFinite(thresholds.entryMaxUsd) && initialMarketCapUsd > thresholds.entryMaxUsd) {
        this.dropToken(token, "initial_marketcap_above_entry_max", {
          marketCap: initialMarketCap,
          marketCapUsd: initialMarketCapUsd,
          entryMaxUsd: thresholds.entryMaxUsd,
        });
        return;
      }
    }
    this.ledger.recordTrade(payload.mint, token.devKey, token.initialBuy, 0, true, false, {
      signature: payload.signature ?? null,
      tsMs: payload.tsMs,
      txType: payload.txType ?? "create",
      tokenAmount: payload.initialBuy,
      solAmount: payload.initialBuy ? payload.initialBuy : 0,
      traderPublicKey: payload.traderPublicKey,
    });
    log("token.create", { mint: payload.mint, devKey: token.devKey, marketCapSol: payload.marketCapSol });
    log("pumpportal.create", {
      mint: payload.mint,
      txType: payload.txType,
      devKey: payload.traderPublicKey,
      marketCapSol: payload.marketCapSol,
      vSolInBondingCurve: payload.vSolInBondingCurve,
      vTokensInBondingCurve: payload.vTokensInBondingCurve,
      initialBuy: payload.initialBuy,
    });
    log("pumpportal.create.raw", payload);
    token._initialMarketCapCheckPassed = true;
    this.trackSubscription(token);
    this.bumpActivity(payload.tsMs);
  }

  async handleTrade(payload) {
    const token = this.store.get(payload.mint);
    if (!token) return;
    const walletPublicKey = this.walletPublicKey;
    const walletBalanceBeforeTrade =
      walletPublicKey ? this.ledger.getBalance(payload.mint, walletPublicKey) : null;
    const payloadName = extractTokenName(payload);
    if (payloadName) token.name = payloadName;
    const pool = normalizePoolName(payload.pool);
    if (pool) token.pool = pool;
    log("pumpportal.trade.raw", {
      mint: payload.mint,
      signature: payload.signature,
      trader: payload.traderPublicKey,
      txType: payload.txType,
      marketCapSol: payload.marketCapSol,
      vSolInBondingCurve: payload.vSolInBondingCurve,
      vTokensInBondingCurve: payload.vTokensInBondingCurve,
      tsMs: payload.tsMs,
    });
    if (pool === "bonk") {
      await this.handleBonkTrade(payload, token);
      return;
    }
    const prev = token.lastSnapshot || {};
    const dvTokens = (payload.vTokensInBondingCurve ?? 0) - (prev.vTokensInBondingCurve ?? 0);
    const dvSol = (payload.vSolInBondingCurve ?? 0) - (prev.vSolInBondingCurve ?? 0);
    token.lastSnapshot = payload;
    const txTypeNormalized = String(payload.txType ?? "").trim().toLowerCase();
    const hasExplicitBuy = txTypeNormalized === "buy" || txTypeNormalized === "create";
    const hasExplicitSell = txTypeNormalized === "sell";
    const isBuyByDelta = dvSol > 0 && dvTokens < 0;
    const isSellByDelta = dvSol < 0 && dvTokens > 0;
    const isBuy = hasExplicitBuy || (!hasExplicitSell && isBuyByDelta);
    const isSell = hasExplicitSell || (!hasExplicitBuy && isSellByDelta);
    const tokenQty = Math.abs(payload.tokenAmount ?? dvTokens ?? 0);
    const solQty = Math.abs(
      Number.isFinite(payload.solAmount) ? payload.solAmount : dvSol ?? 0,
    );
    const tradeMeta = {
      signature: payload.signature ?? null,
      tsMs: payload.tsMs,
      txType: payload.txType,
      tokenAmount: payload.tokenAmount ?? tokenQty,
      solAmount: Number.isFinite(payload.solAmount) ? payload.solAmount : solQty,
      traderPublicKey: payload.traderPublicKey,
    };
    this.ledger.recordTrade(payload.mint, payload.traderPublicKey, tokenQty, solQty, isBuy, isSell, tradeMeta);
    const walletBalanceAfterTrade =
      walletPublicKey ? this.ledger.getBalance(payload.mint, walletPublicKey) : null;
    const walletDelta =
      Number.isFinite(walletBalanceBeforeTrade) && Number.isFinite(walletBalanceAfterTrade)
        ? walletBalanceAfterTrade - walletBalanceBeforeTrade
        : null;
    if (Number.isFinite(walletDelta) && walletDelta !== 0) {
      const movementData = {
        mint: payload.mint,
        before: walletBalanceBeforeTrade,
        after: walletBalanceAfterTrade,
        delta: walletDelta,
        txType: txTypeNormalized,
        signature: payload.signature ?? null,
        solAmount: solQty,
        tokenAmount: tokenQty,
        trader: payload.traderPublicKey ?? null,
      };
      logWalletMovement(movementData);
      logWalletSessionMovement(movementData);
    }
    const ledgerSummary = this.ledger.getSummary(payload.mint);
    log("ledger.update", { mint: payload.mint, ledgerSummary });
    let walletConfirmedEntry = false;
    const tsMs = Number.isFinite(payload.tsMs) ? payload.tsMs : Date.now();
    const entrySubmittedAt =
      token.position && Number.isFinite(token.position.entrySubmittedAt)
        ? token.position.entrySubmittedAt
        : null;
    if (
      walletPublicKey &&
      entrySubmittedAt !== null &&
      !token.position?.entryConfirmed &&
      isBuy &&
      payload.traderPublicKey === walletPublicKey &&
      tsMs >= entrySubmittedAt - 2000
    ) {
      token.position.entryConfirmed = true;
      token.position.entryTxSig = token.position.entryTxSig ?? payload.signature ?? null;
      token.position.entryConfirmedAt = tsMs;
      token.entryInFlight = false;
      walletConfirmedEntry = true;
      log("entry.ws.confirm", {
        mint: token.mint,
        signature: payload.signature ?? null,
        entrySubmittedAt,
        tsMs,
      });
      const confirmDecision = {
        decision: "CONFIRM",
        reason: "entry_confirmed_wallet",
      };
      const prevState = token.state;
      this.updateTokenState(token, confirmDecision, token.metrics?.metrics8 ?? {}, tsMs);
      logWalletSessionStatus({
        mint: token.mint,
        from: prevState,
        to: token.state,
        decision: confirmDecision.decision,
        reason: confirmDecision.reason,
      });
    }
    const { netSolPerSec, gateWindowMs, netSolDelta, topHolderShare, effectiveGateWindowMs } =
      this.computeGateContext(payload, token);
    if (payload.traderPublicKey === token.devKey && isSell) {
      this.devSell.recordDevSell(payload.mint, tokenQty, payload.tsMs);
    }
    if (isBuy && payload.traderPublicKey !== token.devKey) {
      this.devSell.recordBuy(payload.mint, payload.traderPublicKey, tokenQty, payload.tsMs);
    }
    const cachedMetrics8 = token.metrics?.metrics8 ?? null;
    const cachedMetrics25 = token.metrics?.metrics25 ?? null;
    const marketCapReading = this.getMarketCapReading(payload, cachedMetrics25, cachedMetrics8);
    this.bumpActivity(payload.tsMs);
    const devSellState = this.devSell.getState(payload.mint);
    const curvePct = Math.min(Math.max(((totalSupply - (payload.vTokensInBondingCurve ?? 0)) / totalSupply) * 100, 0), 100);
    const event = {
      tsMs: payload.tsMs,
      traderPublicKey: payload.traderPublicKey,
      vTokensInBondingCurve: payload.vTokensInBondingCurve,
      vSolInBondingCurve: payload.vSolInBondingCurve,
      marketCapSol: payload.marketCapSol,
      curvePercentage: curvePct,
    };
    this.metrics.record(payload.mint, event);
    token.lastActivityAt = payload.tsMs;
    const ledgerHolders = this.ledger.getHoldersProxy(payload.mint, token.devKey);
    const metrics = this.metrics.getMetrics(payload.mint, token.devKey);
    const metrics8 = { ...metrics.micro, holdersProxy: ledgerHolders };
    const metrics25 = { ...metrics.watch, holdersProxy: ledgerHolders };
    token.metrics = { metrics8, metrics25 };
    log("metrics.update", {
      mint: payload.mint,
      metrics8,
      metrics25,
      holdersProxy: ledgerHolders,
    });
    this.syncWalletPositionTokenAmounts(token, payload, tokenQty, isBuy, isSell);
    this.maybeAutoClosePosition(payload, token, metrics8, metrics25, isSell);
    this.syncWalletPositionTokenAmounts(token, payload, tokenQty, isBuy, isSell);
    this.maybeAutoClosePosition(payload, token, metrics8, metrics25, isSell);
    const growthSnapshot = this.growth.update(payload.mint, metrics25);
    token.growth = growthSnapshot;
    this.markSubscriptionActivity(payload.mint, payload.tsMs, token.pool);
    this.markSubscriptionActivity(payload.mint, payload.tsMs, token.pool);
    const holdersNow = Number(metrics8?.holdersProxy ?? 0);
    const mcapNow = Number.isFinite(marketCapReading) ? Number(marketCapReading) : null;
    if (!token.position && Number.isFinite(mcapNow)) {
      this.ensureGrowthBaseline(token, payload.tsMs, holdersNow, mcapNow);
    }
    const growthEntry = this.evaluateGrowthEntry(
      token,
      payload.tsMs,
      holdersNow,
      mcapNow,
      Number(topHolderShare ?? 0),
      devSellState
    );
    const state = {
      position: token.position,
      devSell: devSellState,
      growth: growthSnapshot,
      pool: token.pool ?? null,
    };
    const marketCapGate = this.evaluateMarketCapGate(marketCapReading, {
      skipAboveMax: Boolean(token._initialMarketCapCheckPassed),
    });
    if (!token.position && !marketCapGate.ok) {
      this.logMarketCapGate(payload.mint, marketCapReading, marketCapGate.reason);
      const decision = {
        decision: "RESCHEDULE",
        reason: `marketcap_${marketCapGate.reason}`,
        delayMs: 1200,
      };
      this.publishDecision(payload, token, metrics8, metrics25, decision, growthSnapshot, state, {
        ledgerSummary,
      });
      return;
    }
    await this.finalizeTrade(payload, token, metrics8, metrics25, marketCapReading, {
      tokenQty,
      solQty,
      dvTokens,
      dvSol,
      curvePct,
      ledgerSummary,
      netSolPerSec,
      gateWindowMs,
      netSolDelta,
      effectiveGateWindowMs,
      topHolderShare,
      growthEntry,
    }, growthSnapshot);
  }

  async handleBonkTrade(payload, token) {
    const pool = normalizePoolName(payload.pool);
    if (pool) token.pool = pool;
    log("bonk.trade", {
      mint: payload.mint,
      pool: payload.pool,
      txType: payload.txType,
      marketCapSol: payload.marketCapSol,
      tokensInPool: payload.tokensInPool,
      tsMs: payload.tsMs,
    });
    const cachedMetrics8 = token.metrics?.metrics8 ?? null;
    const cachedMetrics25 = token.metrics?.metrics25 ?? null;
    const marketCapReading = this.getMarketCapReading(payload, cachedMetrics25, cachedMetrics8);
    const prevSnapshot = token.lastSnapshot ?? {};
    const tokensInPool = Number.isFinite(Number(payload.tokensInPool))
      ? Number(payload.tokensInPool)
      : null;
    const prevTokensInPool = Number.isFinite(Number(prevSnapshot.tokensInPool))
      ? prevSnapshot.tokensInPool
      : null;
    const dvTokens = tokensInPool !== null && prevTokensInPool !== null
      ? tokensInPool - prevTokensInPool
      : null;
    const prevSol = Number.isFinite(Number(prevSnapshot.vSolInBondingCurve))
      ? prevSnapshot.vSolInBondingCurve
      : null;
    const currentSol = Number.isFinite(Number(payload.vSolInBondingCurve))
      ? payload.vSolInBondingCurve
      : null;
    const dvSol = currentSol !== null && prevSol !== null
      ? currentSol - prevSol
      : null;
    const curvePct = computeCurveFromTokens(tokensInPool) ?? payload.curvePercentage ?? null;
    const event = {
      tsMs: payload.tsMs,
      traderPublicKey: payload.traderPublicKey,
      vTokensInBondingCurve: tokensInPool,
      vSolInBondingCurve: payload.vSolInBondingCurve ?? null,
      marketCapSol: payload.marketCapSol,
      curvePercentage: curvePct,
    };
    this.metrics.record(payload.mint, event);
    token.lastActivityAt = payload.tsMs;
    token.lastSnapshot = { ...payload, tokensInPool };
    const tradeSide = classifyTradeSide(payload);
    let isBuy = tradeSide === "buy";
    let isSell = tradeSide === "sell";
    if (!isBuy && !isSell && dvTokens !== null) {
      isBuy = dvTokens < 0;
      isSell = dvTokens > 0;
    }
    const rawTokenQty = payload.tokenAmount ?? dvTokens ?? 0;
    const tokenQty = Math.abs(rawTokenQty);
    const solQty = Math.abs(Number.isFinite(payload.solAmount) ? payload.solAmount : 0);
    const tradeMeta = {
      signature: payload.signature ?? null,
      tsMs: payload.tsMs,
      txType: payload.txType,
      tokenAmount: payload.tokenAmount ?? tokenQty,
      solAmount: Number.isFinite(payload.solAmount) ? payload.solAmount : solQty,
      traderPublicKey: payload.traderPublicKey,
    };
    this.ledger.recordTrade(payload.mint, payload.traderPublicKey, tokenQty, solQty, isBuy, isSell, tradeMeta);
    const ledgerSummary = this.ledger.getSummary(payload.mint);
    log("ledger.update", { mint: payload.mint, ledgerSummary });
    const { netSolPerSec, gateWindowMs, netSolDelta, topHolderShare, effectiveGateWindowMs } =
      this.computeGateContext(payload, token);
    if (payload.traderPublicKey === token.devKey && isSell) {
      this.devSell.recordDevSell(payload.mint, tokenQty, payload.tsMs);
    }
    if (isBuy && payload.traderPublicKey !== token.devKey) {
      this.devSell.recordBuy(payload.mint, payload.traderPublicKey, tokenQty, payload.tsMs);
    }
    const ledgerHolders = this.ledger.getHoldersProxy(payload.mint, token.devKey);
    const metrics = this.metrics.getMetrics(payload.mint, token.devKey);
    const metrics8 = { ...metrics.micro, holdersProxy: ledgerHolders };
    const metrics25 = { ...metrics.watch, holdersProxy: ledgerHolders };
    token.metrics = { metrics8, metrics25 };
    log("metrics.update", {
      mint: payload.mint,
      metrics8,
      metrics25,
      holdersProxy: ledgerHolders,
    });
    const growthSnapshot = this.growth.update(payload.mint, metrics25);
    token.growth = growthSnapshot;
    const devSellState = this.devSell.getState(payload.mint);
    const holdersNow = Number(metrics8?.holdersProxy ?? 0);
    const mcapNow = Number.isFinite(marketCapReading) ? Number(marketCapReading) : null;
    if (!token.position && Number.isFinite(mcapNow)) {
      this.ensureGrowthBaseline(token, payload.tsMs, holdersNow, mcapNow);
    }
    const growthEntry = this.evaluateGrowthEntry(
      token,
      payload.tsMs,
      holdersNow,
      mcapNow,
      Number(topHolderShare ?? 0),
      devSellState
    );
    const state = {
      position: token.position,
      devSell: devSellState,
      growth: growthSnapshot,
      pool: token.pool ?? null,
    };
    const marketCapGate = this.evaluateMarketCapGate(marketCapReading, {
      skipAboveMax: Boolean(token._initialMarketCapCheckPassed),
    });
    if (!token.position && !marketCapGate.ok) {
      this.logMarketCapGate(payload.mint, marketCapReading, marketCapGate.reason);
      const decision = {
        decision: "RESCHEDULE",
        reason: `marketcap_${marketCapGate.reason}`,
        delayMs: 1200,
      };
      this.publishDecision(payload, token, metrics8, metrics25, decision, growthSnapshot, state, {
        ledgerSummary,
      });
      return;
    }
    await this.finalizeTrade(payload, token, metrics8, metrics25, marketCapReading, {
      tokenQty,
      solQty,
      dvTokens: dvTokens ?? 0,
      dvSol: dvSol ?? 0,
      curvePct,
      ledgerSummary,
      netSolPerSec,
      gateWindowMs,
      netSolDelta,
      effectiveGateWindowMs,
      topHolderShare,
      growthEntry,
    }, growthSnapshot);
  }

  updateTokenState(token, decision, metrics8, tsMs) {
    const prev = token.state;
    let next = prev;
    const observeTimeout = config.decision.gates.observingTimeoutMs ?? 30000;
    if (prev === "OBSERVING") {
      const elapsed = tsMs - (token.observeStart ?? tsMs);
      if (elapsed >= observeTimeout) {
        log("token.state.timeout", { mint: token.mint, state: prev, elapsed });
        this.dropToken(token, "observing_timeout", { elapsed });
        return;
      }
    }
    if (token.position) {
      if (!token.position.entryConfirmed) {
        next = "ENTRY_PENDING";
      } else {
        next = token.position.exiting ? "EXITING" : "POSITION";
      }
    } else if (decision.decision === "ENTRY") {
      next = "ENTRY_READY";
    } else if (decision.decision === "EXIT") {
      next = "EXIT_READY";
    } else if (prev === "OBSERVING") {
      const elapsed = tsMs - (token.observeStart ?? 0);
      if (elapsed >= DecisionConfig.microWindowMs || (metrics8?.events ?? 0) >= DecisionConfig.microThresholds.events) {
        next = "WATCHLIST";
      }
    }
    if (prev !== next) {
      const statusData = {
        mint: token.mint,
        from: prev,
        to: next,
        decision: decision?.decision ?? null,
        reason: decision?.reason ?? null,
        holdersProxy: metrics8?.holdersProxy ?? null,
        gateDecision: decision?.decision ?? null,
      };
      logSessionStatus(statusData);
      logWalletSessionStatus(statusData);
      log("token.state", { mint: token.mint, from: prev, to: next, tsMs });
      token.state = next;
      if (next === "OBSERVING" || next === "WATCHLIST") {
        this.trackSubscription(token);
      }
    }
  }

  trackSubscription(token) {
    if (!token) return;
    const lastActivity = Number.isFinite(token.lastActivityAt)
      ? token.lastActivityAt
      : token.observeStart;
    this.subscriptionManager?.enqueue(token.mint);
    if (lastActivity) {
      this.subscriptionManager?.touch(token.mint, lastActivity, token.pool ?? null);
    }
  }

  markSubscriptionActivity(mint, tsMs, pool) {
    if (!mint) return;
    this.subscriptionManager?.touch(mint, tsMs, pool);
  }

  clearSubscription(mint) {
    this.subscriptionManager?.forceUnsubscribe(mint);
  }

  syncWalletPositionTokenAmounts(token, payload, tokenQty, isBuy, isSell) {
    if (!this.walletPublicKey) return;
    if (!token || !payload) return;
    const traderKey = payload.traderPublicKey;
    if (traderKey !== this.walletPublicKey) return;
    if (isBuy) {
      if (token.position) {
        token.position.entryTokenQty = tokenQty;
      } else {
        token._pendingEntryTokenQty = tokenQty;
      }
    }
    if (isSell && token.position) {
      token.position.soldTokenQty = (token.position.soldTokenQty ?? 0) + tokenQty;
    }
  }

  maybeAutoClosePosition(payload, token, metrics8, metrics25, isSell) {
    if (!this.walletPublicKey || !token || !payload || !isSell) return false;
    if (payload.traderPublicKey !== this.walletPublicKey) return false;
    if (token._exitPending) return false;
    const position = token.position;
    if (!position || position.exiting || !position.entryConfirmed) return false;
    const entryQty = position.entryTokenQty;
    const soldQty = position.soldTokenQty ?? 0;
    const walletBalance = this.ledger.getBalance(payload.mint, this.walletPublicKey);
    const soldAllByQty =
      Number.isFinite(entryQty) && entryQty > 0 && Number.isFinite(soldQty) && soldQty >= entryQty;
    const hasEntryQty = Number.isFinite(entryQty) && entryQty > 0;
    const soldAllByBalance = hasEntryQty && walletBalance <= 0;
    if (!soldAllByQty && !soldAllByBalance) return false;
    const metrics = metrics25 ?? metrics8 ?? token.metrics?.metrics25 ?? token.metrics?.metrics8 ?? null;
    this.completePositionClosure(token, metrics, {
      signature: payload.signature ?? null,
      reason: "ledger",
      notes: "auto_close_by_tokens",
    });
    return true;
  }

  completePositionClosure(token, metrics, options = {}) {
    if (!token?.position) return;
    const position = token.position;
    const exitSignature = options.signature ?? position.exitSignature ?? null;
    token.position = {
      ...position,
      exiting: true,
      exitSignature,
      closedAt: Number.isFinite(options.timestamp) ? options.timestamp : Date.now(),
    };
      log("token.exit", {
        mint: token.mint,
        signature: exitSignature,
        reason: options.reason ?? "exit",
        entryTokenQty: position.entryTokenQty ?? null,
      });
    const exitMetrics = metrics ?? token.metrics?.metrics25 ?? token.metrics?.metrics8 ?? null;
    const exitPrice = DecisionEngine.priceProxy(exitMetrics);
    const entryPrice = token.position.entryPriceProxy;
    const pnlPct =
      typeof entryPrice === "number" &&
      typeof exitPrice === "number" &&
      Number.isFinite(entryPrice) &&
      Number.isFinite(exitPrice)
        ? (exitPrice - entryPrice) / entryPrice
        : null;
    logPositionHistory({
      action: "EXIT",
      mint: token.mint,
      name: token.name ?? token.metadata?.name ?? null,
      entryPrice: entryPrice ?? null,
      exitPrice: exitPrice ?? null,
      pnlPct,
      signature: exitSignature,
      notes: options.notes ?? options.reason ?? "exit",
    });
    const exitTime = Number.isFinite(options.timestamp) ? options.timestamp : Date.now();
    token.position = null;
    token._entryCooldownUntil = null;
    token._hasTraded = true;
    token.cooldownUntil = exitTime + this.entryCooldownAfterExitMs;
    const exitDropReason = "exit_complete_no_reentry";
    if (this.allowReentryAfterExit) {
      if (!token._dropped) {
        token.state = "OBSERVING";
        token.observeStart = Date.now();
        this.trackSubscription(token);
      }
    } else if (!token._dropped) {
      this.dropToken(token, exitDropReason, {
        reason: options.reason ?? "exit",
        allowReentryAfterExit: this.allowReentryAfterExit,
      });
    }
  }

  getMarketCapReading(payload, metrics25, metrics8) {
    return (
      Number.isFinite(payload.marketCapSol)
        ? payload.marketCapSol
        : metrics25?.marketCap ?? metrics8?.marketCap ?? null
    );
  }

  evaluateMarketCapGate(marketCap, options = {}) {
    const thresholds = this.getMarketCapThresholds();
    const skipAboveMax = Boolean(options.skipAboveMax);
    if (!Number.isFinite(marketCap)) return { ok: false, reason: "missing" };
    if (Number.isFinite(thresholds.entryMinSol) && marketCap < thresholds.entryMinSol) {
      return { ok: false, reason: "below_min" };
    }
    if (!skipAboveMax && Number.isFinite(thresholds.entryMaxSol) && marketCap > thresholds.entryMaxSol) {
      return { ok: false, reason: "above_max" };
    }
    return { ok: true, reason: null };
  }

  logMarketCapGate(mint, marketCap, reason) {
    const thresholds = this.getMarketCapThresholds();
    const resolvedReason = reason ?? (marketCap === null
      ? "missing"
      : Number.isFinite(thresholds.entryMinSol) && marketCap < thresholds.entryMinSol
        ? "below_min"
        : "above_max");
    log("marketcap.gate", {
      mint,
      marketCap,
      reason: resolvedReason,
      min: thresholds.entryMinSol,
      max: thresholds.entryMaxSol,
    });
  }

  publishDecision(payload, token, metrics8, metrics25, decision, growthSnapshot, state, gateInfo = {}) {
    token.decisions.push(decision);
    token.metrics = { metrics8, metrics25 };
    this.updateTokenState(token, decision, metrics8, payload.tsMs);
    const gateLog = {
      holdersProxy: metrics8?.holdersProxy ?? 0,
      buys: gateInfo.ledgerSummary?.buys ?? 0,
      sells: gateInfo.ledgerSummary?.sells ?? 0,
      uniqueBuyers: metrics8?.uniqueNonDev ?? 0,
      netSolPerSec: gateInfo.netSolPerSec ?? 0,
      gateWindowMs: gateInfo.gateWindowMs ?? 0,
      effectiveGateWindowMs: gateInfo.effectiveGateWindowMs ?? gateInfo.gateWindowMs ?? 0,
      resolvedHoldersProxy: gateInfo.resolvedHoldersProxy ?? 0,
      holdersReliable: gateInfo.holdersReliable ?? false,
      allowHighHolderShare: gateInfo.allowHighHolderShare ?? false,
      microFallHold: Boolean(decision.microHoldPrevented),
      microFallHoldReason: decision.microHoldReason ?? null,
      decision: decision.decision,
      reason: decision.reason,
      growthEntryAllowed: gateInfo.growthEntryAllowed ?? false,
      growthEntryDebug: gateInfo.growthEntry ?? null,
    };
    log("gate.check", {
      mint: payload.mint,
      decision,
      state: token.state,
      metrics8,
      metrics25,
      growth: growthSnapshot ?? state?.growth ?? token.growth ?? null,
      gateTrace: decision.gateTrace ?? null,
      gateLog,
    });
  }

  async finalizeTrade(payload, token, metrics8, metrics25, marketCapReading, context = {}, precomputedGrowth = null) {
    const {
      tokenQty = 0,
      solQty = 0,
      dvTokens = 0,
      dvSol = 0,
      curvePct = null,
      ledgerSummary = null,
      netSolPerSec = 0,
      gateWindowMs = 0,
      netSolDelta = 0,
      topHolderShare = 0,
    } = context;
    const effectiveGateWindowMs = context.effectiveGateWindowMs ?? gateWindowMs;
    const growthSnapshot = precomputedGrowth ?? this.growth.update(payload.mint, metrics25);
    token.growth = growthSnapshot;
    log("growth.update", { mint: payload.mint, ...growthSnapshot });
    this.updateMicroFall(token, growthSnapshot, marketCapReading, metrics8);
    const runnerState = this.updateRunnerState(
      token,
      {
        eventTs: payload.tsMs,
        netSolPerSec,
        gateWindowMs,
      },
      marketCapReading,
      metrics8,
    );
    const devSellState = this.devSell.getState(payload.mint);
    const now = payload.tsMs ?? Date.now();
    const state = {
      position: token.position,
      devSell: devSellState,
      growth: growthSnapshot,
      pool: token.pool ?? null,
      runner: runnerState,
    };
    if (token.cooldownUntil && now < token.cooldownUntil) {
      const decision = {
        decision: "RESCHEDULE",
        reason: "cooldown",
        delayMs: 1200,
      };
      this.publishDecision(payload, token, metrics8, metrics25, decision, growthSnapshot, state, {
        ledgerSummary,
      });
      return;
    }
    if (token.cooldownUntil && now >= token.cooldownUntil) {
      token.cooldownUntil = null;
    }
    if (token.state !== "POSITION" && token.position?.entrySubmittedAt && !token.position.entryConfirmed) {
      const elapsed = now - token.position.entrySubmittedAt;
      const inflightGraceMs = Math.max(this.entryPendingTimeoutMs, 120_000);
      const timeoutMs = token.entryInFlight ? inflightGraceMs : this.entryPendingTimeoutMs;
      if (elapsed >= timeoutMs) {
        if (token.entryInFlight) {
          log("entry.pending.slow_confirm", {
            mint: token.mint,
            elapsed,
            timeoutMs,
          });
          const decision = {
            decision: "RESCHEDULE",
            reason: "entry_inflight_slow_confirm",
            delayMs: 2000,
          };
          this.publishDecision(payload, token, metrics8, metrics25, decision, growthSnapshot, state, {
            ledgerSummary,
          });
          return;
        }
        token.position = null;
        token.entryInFlight = false;
        this.dropToken(token, "entry_pending_timeout", {
          elapsed,
          pendingTimeoutMs: timeoutMs,
        });
        return;
      }
      const decision = {
        decision: "RESCHEDULE",
        reason: "entry_pending",
        delayMs: 1200,
      };
      this.publishDecision(payload, token, metrics8, metrics25, decision, growthSnapshot, state, {
        ledgerSummary,
      });
      return;
    }
    const exitLevels = DecisionEngine.computeExitLevels(state);
    const holdersNow = Number(metrics8?.holdersProxy ?? 0);
    const mcapNow = Number.isFinite(marketCapReading) ? Number(marketCapReading) : null;
    const shouldEnsureBaseline = !context.growthEntry && !token.position && Number.isFinite(mcapNow);
    if (shouldEnsureBaseline) {
      this.ensureGrowthBaseline(token, payload.tsMs, holdersNow, mcapNow);
    }
    const growthEntry =
      context.growthEntry ??
      this.evaluateGrowthEntry(
        token,
        payload.tsMs,
        holdersNow,
        mcapNow,
        Number(topHolderShare ?? 0),
        devSellState
      );

    if (growthEntry.ok && devSellState && !devSellState.absorbed) {
      devSellState.absorbed = true;
    }

    const dropDevSellWindowMs = Math.max(
      Number(config.decision.gates.earlySell.devSellWindowMs ?? 8000),
      Number((config.decision.growthEntry?.maxWindowMs ?? 22000)),
    );
    if (
      devSellState.lastSellAt &&
      !devSellState.absorbed &&
      !growthEntry.ok &&
      dropDevSellWindowMs > 0 &&
      payload.tsMs - devSellState.lastSellAt >= dropDevSellWindowMs
    ) {
      this.dropToken(token, "dev_sell_dead", {
        lastSellAt: devSellState.lastSellAt,
        dropWindowMs: dropDevSellWindowMs,
        growthEntryState: growthEntry.debug ?? null,
      });
      return;
    }
    const rawHoldersProxy = metrics8?.holdersProxy ?? 0;
    const fallbackHoldersProxy =
      rawHoldersProxy > 0
        ? rawHoldersProxy
        : Math.max(metrics8?.uniqueNonDev ?? 0, 0);
    const holdersReliable = fallbackHoldersProxy >= (config.decision.gates.minHoldersForShare ?? 20);
    const allowHighHolderShare = growthEntry.ok || !holdersReliable;
    const gateContext = {
      netSolPerSec,
      gateWindowMs,
      topHolderShare,
      eventTs: payload.tsMs,
      growthEntryAllowHolderShare: growthEntry.ok,
      growthEntryDebug: growthEntry.debug ?? null,
      growthEntryIgnoreDevSell: growthEntry.ok,
      resolvedHoldersProxy: fallbackHoldersProxy,
      holdersReliable,
      allowHighHolderShare,
      effectiveGateWindowMs,
      microFall: token._microFall ?? null,
      runner: runnerState,
      metrics8,
      marketCap: mcapNow,
    };
    // ---- FORCE ENTRY ON RUNNER WINDOW ----
    let decision = null;
    if (
      !token.position &&
      runnerState?.entryArmed &&
      runnerState.entryUntil &&
      payload.tsMs <= runnerState.entryUntil &&
      growthEntry?.ok &&
      !token._entryPending
    ) {
      decision = {
        decision: "ENTRY",
        reason: "runner_entry_window",
        levels: DecisionEngine.computeExitLevels({ position: null }),
      };
    }
    if (!decision) {
      decision = DecisionEngine.nextDecision(state, metrics8, metrics25, gateContext);
    }
    if (decision.decision === "ENTRY" && token.entryInFlight) {
      log("entry.blocked", {
        mint: token.mint,
        reason: "entry_inflight",
        entryUntil: token.entryUntil ?? null,
      });
      decision = {
        decision: "RESCHEDULE",
        reason: "entry_inflight",
        delayMs: 1200,
      };
    }
    const simplifiedEntryCandidate = this.isSimplifiedEntryCandidate(payload, token);
    const simplifiedEntryReady = simplifiedEntryCandidate && this.isSimplifiedEntryReady(payload, token, metrics8, metrics25);
    if (!token.position && simplifiedEntryReady && decision.decision !== "ENTRY") {
      decision = {
        decision: "ENTRY",
        reason: "simplified_signals",
        levels: exitLevels,
      };
    }
    const entryAllowed =
      !this.entryReadyLock || this.entryReadyLock === token.mint || Boolean(token.position);
    const microFallState = token._microFall ?? null;
    if (decision.decision === "ENTRY" && !token.position) {
      if (!entryAllowed) {
        decision = {
          decision: "RESCHEDULE",
          reason: "entry_ready_limit",
          delayMs: 1200,
        };
      } else {
        this.entryReadyLock = token.mint;
      }
    }
    if (decision.decision === "ENTRY" && !token.position) {
      const microBlock = this.shouldBlockEntryForMicroFall(microFallState, metrics8, token);
      if (microBlock) {
        decision = {
          decision: "RESCHEDULE",
          reason: microBlock.reason,
          delayMs: microBlock.delayMs,
        };
        if (this.entryReadyLock === token.mint) {
          this.entryReadyLock = null;
        }
      }
    }
    const gateInfo = {
      ledgerSummary,
      netSolPerSec,
      netSolDelta,
      gateWindowMs,
      effectiveGateWindowMs,
      resolvedHoldersProxy: fallbackHoldersProxy,
      holdersReliable,
      allowHighHolderShare,
      growthEntry: growthEntry.debug ?? null,
      growthEntryAllowed: growthEntry.ok,
      runner: runnerState,
      metrics8,
      metrics25,
      marketCap: mcapNow,
    };
    if (decision.decision === "ENTRY" && !token.position && token._hasTraded) {
      decision = {
        decision: "RESCHEDULE",
        reason: "already_traded",
        delayMs: 1200,
      };
      if (this.entryReadyLock === token.mint) {
        this.entryReadyLock = null;
      }
    }
    const maxConcurrent = Number(config.decision.maxConcurrentPositions ?? 0);
    if (maxConcurrent > 0) {
      const activePositions = this.getOpenPositionCount();
      gateInfo.activePositions = activePositions;
      if (decision.decision === "ENTRY" && !token.position && activePositions >= maxConcurrent) {
        log("position.limit", {
          mint: payload.mint,
          activePositions,
          maxConcurrent,
        });
        decision = {
          decision: "RESCHEDULE",
          reason: "position_limit",
          gateTrace: {
            ...(decision.gateTrace ?? {}),
            positionLimitReached: true,
          },
        };
        if (this.entryReadyLock === token.mint) {
          this.entryReadyLock = null;
        }
        gateInfo.positionLimitReached = true;
      }
   }
    const cooldownUntil = token._entryCooldownUntil ?? 0;
    const entryBusy = Boolean(token._entryPending) || this.pendingEntryMints.has(payload.mint);
    const entryQueueBusy =
      decision.decision === "ENTRY" &&
      !token.position &&
      this.pendingEntryMints.size > 0 &&
      !this.pendingEntryMints.has(payload.mint);
    if (entryQueueBusy) {
      decision = {
        decision: "RESCHEDULE",
        reason: "entry_queue_busy",
        delayMs: 1200,
      };
      if (this.entryReadyLock === token.mint) {
        this.entryReadyLock = null;
      }
    }
    if (decision.decision === "ENTRY" && !token.position && (entryBusy || now < cooldownUntil)) {
      decision = {
        decision: "RESCHEDULE",
        reason: entryBusy ? "entry_pending" : "entry_cooldown",
        delayMs: 1200,
      };
      if (this.entryReadyLock === token.mint) {
        this.entryReadyLock = null;
      }
    }
    this.publishDecision(payload, token, metrics8, metrics25, decision, growthSnapshot, state, gateInfo);
    log("snapshot.delta", {
      mint: payload.mint,
      tsMs: payload.tsMs,
      deltaTokens: tokenQty,
      deltaSol: solQty,
      dvTokens,
      dvSol,
      curvePct,
      ledgerSummary,
      metrics8,
      metrics25,
      growth: growthSnapshot,
      decision: decision.decision,
    });
    const entryUsesSimplifiedSignals =
      simplifiedEntryReady && decision.decision === "ENTRY" && decision.reason === "simplified_signals";
    if (entryUsesSimplifiedSignals) {
      decision = {
        decision: "RESCHEDULE",
        reason: "simplified_blocked",
        delayMs: 1800,
      };
      if (this.entryReadyLock === token.mint) {
        this.entryReadyLock = null;
      }
    }
    if (decision.decision === "ENTRY" && !token.position && !token._entryPending && !this.pendingEntryMints.has(payload.mint)) {
      this.pendingEntryMints.add(payload.mint);
      const cooldownMs = Number(config.decision.entryCooldownMs ?? 1500);
      token._entryCooldownUntil = now + cooldownMs;
      await this.handleEntry(payload.mint);
      return;
    }
    const canExit =
      decision.decision === "EXIT" &&
      token.position &&
      !token.position.exiting &&
      (!token.position.exitRetryAt || Date.now() >= token.position.exitRetryAt);
    if (canExit) {
      await this.handleExit(payload.mint);
    }
  }

  computeGateContext(payload, token) {
    const gateSnapshot = token._gateSnapshot ?? {};
    const lastNetSolFlow = Number.isFinite(gateSnapshot.netSolFlow) ? gateSnapshot.netSolFlow : null;
    const gateWindowMs = gateSnapshot.tsMs
      ? Math.max(payload.tsMs - (gateSnapshot.tsMs ?? payload.tsMs), 1)
      : Math.max(DecisionConfig.microWindowMs, 8000);
    const netSolFlow = this.ledger.getNetSolFlow(payload.mint);
    const minWindowMs = Math.max(config.decision.gates.minGateWindowMs ?? 1000, 200);
    const effectiveGateWindowMs = Math.max(gateWindowMs, minWindowMs);
    const netSolDelta = lastNetSolFlow !== null ? netSolFlow - lastNetSolFlow : 0;
    const netSolPerSec =
      effectiveGateWindowMs > 0
        ? netSolDelta / Math.max(effectiveGateWindowMs / 1000, 1)
        : 0;
    const topHolderShare = this.ledger.getTopHolderShare(payload.mint);
    token._gateSnapshot = { netSolFlow, tsMs: payload.tsMs };
    return { netSolPerSec, gateWindowMs, netSolDelta, topHolderShare, effectiveGateWindowMs };
  }

  ensureGrowthBaseline(token, tsMs, holdersNow, marketCapNow) {
    const cfg = config.decision.growthEntry ?? {};
    if (!cfg.enabled) return;
    if (!token) return;
    if (!Number.isFinite(tsMs)) return;

    token._growthEntry = token._growthEntry ?? {
      baselineAt: null,
      baselineHolders: null,
      baselineMcapSol: null,
      passes: 0,
      lastCheckAt: null,
    };

    const observeStart = Number.isFinite(token.observeStart) ? token.observeStart : tsMs;
    const earliestBaselineAt = observeStart + (cfg.baselineDelayMs ?? 1500);

    if (token._growthEntry.baselineAt !== null) return;
    if (tsMs < earliestBaselineAt) return;

    if (!Number.isFinite(holdersNow) || !Number.isFinite(marketCapNow) || marketCapNow <= 0) return;

    token._growthEntry.baselineAt = tsMs;
    token._growthEntry.baselineHolders = holdersNow;
    token._growthEntry.baselineMcapSol = marketCapNow;
    token._growthEntry.passes = 0;
    token._growthEntry.lastCheckAt = tsMs;

    log("growth_entry.baseline", {
      mint: token.mint,
      baselineAt: tsMs,
      holders: holdersNow,
      marketCapSol: marketCapNow,
    });
  }

  evaluateGrowthEntry(token, tsMs, holdersNow, marketCapNow, topHolderSharePct, devSellState) {
    const cfg = config.decision.growthEntry ?? {};
    if (!cfg.enabled) return { ok: false, reason: "disabled" };
    if (!token || token.position) return { ok: false, reason: "in_position_or_missing" };
    if (!Number.isFinite(tsMs)) return { ok: false, reason: "bad_ts" };
    if (!Number.isFinite(holdersNow) || holdersNow < 0) return { ok: false, reason: "holders_missing" };
    if (!Number.isFinite(marketCapNow) || marketCapNow <= 0) return { ok: false, reason: "mcap_missing" };

    const state = (token._growthEntry = token._growthEntry ?? {});
    if (
      !Number.isFinite(state.baselineAt) ||
      !Number.isFinite(state.baselineHolders) ||
      !Number.isFinite(state.baselineMcapSol)
    ) {
      return { ok: false, reason: "baseline_missing" };
    }

    const elapsed = tsMs - state.baselineAt;
    const minWindow = cfg.minWindowMs ?? 7000;
    const maxWindow = cfg.maxWindowMs ?? 22000;
    if (elapsed < minWindow) return { ok: false, reason: "window_too_short", elapsed };
    if (elapsed > maxWindow) return { ok: false, reason: "window_too_long", elapsed };

    const maxTop = cfg.maxTopHolderSharePct ?? 45;
    if (Number.isFinite(topHolderSharePct) && topHolderSharePct > maxTop) {
      state.passes = 0;
      return { ok: false, reason: "top_holder_too_high", topHolderSharePct };
    }

    if (cfg.blockIfDevSold) {
      const devSold =
        Boolean(devSellState?.devSold) ||
        Boolean(devSellState?.sold) ||
        (Number.isFinite(devSellState?.devSells) && devSellState.devSells > 0) ||
        (Array.isArray(devSellState?.events) && devSellState.events.some((e) => e?.type === "dev_sell"));
      if (devSold) {
        state.passes = 0;
        return { ok: false, reason: "dev_sold_block" };
      }
    }

    const baseH = Math.max(state.baselineHolders, 0);
    const baseM = Math.max(state.baselineMcapSol, 0.0000001);

    const holdersDelta = holdersNow - baseH;
    const mcapDelta = marketCapNow - baseM;
    const holdersMult = (holdersNow + 1) / (baseH + 1);
    const mcapMult = marketCapNow / baseM;

    const minHMult = cfg.minHoldersMult ?? 2.0;
    const minMMult = cfg.minMcapMult ?? 1.6;
    const minHDelta = cfg.minHoldersDelta ?? 10;
    const minMDelta = cfg.minMcapDeltaSol ?? 12;

    const multPass = holdersMult >= minHMult && mcapMult >= minMMult;
    const deltaPass = holdersDelta >= minHDelta && mcapDelta >= minMDelta;

    const passed = multPass && deltaPass;
    state.passes = passed ? (Number(state.passes ?? 0) + 1) : 0;
    state.lastCheckAt = tsMs;

    const required = cfg.requiredPasses ?? 2;
    const debug = {
      elapsedMs: elapsed,
      baselineHolders: baseH,
      baselineMcapSol: baseM,
      holdersNow,
      marketCapNow,
      holdersDelta,
      mcapDeltaSol: mcapDelta,
      holdersMult,
      mcapMult,
      multPass,
      deltaPass,
      passes: state.passes,
      requiredPasses: required,
    };

    log("growth_entry.check", { mint: token.mint, ...debug });

    if (state.passes >= required) {
      log("growth_entry.pass", { mint: token.mint, ...debug });
      return { ok: true, reason: "growth_multipliers", debug };
    }

    return { ok: false, reason: "not_enough_passes", debug };
  }

  dropToken(token, reason, context = {}) {
    if (!token || token._dropped || this.droppedMints.has(token.mint)) return false;
    token._dropped = true;
    token.dropReason = reason ?? token.dropReason ?? null;
    this.droppedMints.add(token.mint);
    token.state = "DROPPED";
    this.clearSubscription(token.mint);
    log("token.drop", {
      mint: token.mint,
      reason,
      ...context,
    });
    return true;
  }

  updateMicroFall(token, growthSnapshot, marketCap, metrics8) {
    if (!growthSnapshot) return;
    const now = Date.now();
    const drawdown = Number(growthSnapshot.drawdown ?? 0);
    const thresholdFrac = (config.signal.microFallDrawdownPct ?? 8) / 100;
    const recoveryFrac = (config.signal.microFallRecoveryPct ?? 2) / 100;
    const pendingTimeout = config.signal.microFallPendingTimeoutMs ?? 30_000;
    const micro = token._microFall ?? { state: "idle" };
    const holdersNow =
      metrics8 && Number.isFinite(metrics8.holdersProxy) ? Number(metrics8.holdersProxy) : null;
    const uniqueNow =
      metrics8 && Number.isFinite(metrics8.uniqueNonDev) ? Number(metrics8.uniqueNonDev) : null;
      if (drawdown >= thresholdFrac) {
        if (micro.state !== "active") {
          micro.state = "active";
          micro.drawdown = drawdown;
          micro.detectedAt = now;
          micro.pendingSince = now;
          micro.marketCapAtDrop = marketCap;
          micro.maxDrawdown = drawdown;
          micro.holdersAtDrop = holdersNow;
          micro.uniqueAtDrop = uniqueNow;
          log("microfall.detected", {
            mint: token.mint,
            drawdown,
            thresholdPct: thresholdFrac * 100,
            marketCap,
          });
          if (token.position?.entryConfirmed) {
            this.recordPositionMicroFall(token.position, now, marketCap);
          }
        } else {
          micro.maxDrawdown = Math.max(micro.maxDrawdown ?? drawdown, drawdown);
          micro.pendingSince = micro.pendingSince ?? now;
        }
      micro.lastDrawdown = drawdown;
      micro.lastUpdatedAt = now;
      micro.lastHolders = holdersNow;
      micro.lastUnique = uniqueNow;
    } else if (micro.state === "active") {
      micro.lastDrawdown = drawdown;
      micro.lastUpdatedAt = now;
      micro.lastHolders = holdersNow;
      micro.lastUnique = uniqueNow;
      const maxDrawdown = micro.maxDrawdown ?? drawdown;
      const recoverThreshold = Math.max(maxDrawdown - recoveryFrac, 0);
      const timedOut =
        micro.pendingSince !== null && now - micro.pendingSince >= pendingTimeout;
      if (drawdown <= recoverThreshold || timedOut) {
        const timedOutDrop = timedOut && drawdown > recoverThreshold;
        micro.state = "recovered";
        micro.recoveredAt = now;
        micro.recoveryDrawdown = drawdown;
        micro.recoveryFromTimeout = timedOutDrop;
        micro.pendingSince = null;
        micro.maxDrawdown = null;
        micro.detectedAt = null;
        log("microfall.recovered", {
          mint: token.mint,
          drawdown,
          recoveryPct: recoveryFrac * 100,
          marketCap,
          timedOut: timedOutDrop,
        });
        if (timedOutDrop) {
          log("microfall.timeout", {
            mint: token.mint,
            pendingMs: now - (micro.pendingSince ?? now),
            drawdown,
          });
          this.dropToken(token, "microfall_timeout", {
            pendingMs: now - (micro.pendingSince ?? now),
            marketCap,
            drawdown,
          });
        }
      }
    }
    token._microFall = micro;
  }

  updateRunnerState(token, context = {}, marketCap = null, metrics8 = null) {
    if (!token) return null;
    const cfg = config.decision.runner ?? {};
    const now = Number.isFinite(context.eventTs) ? context.eventTs : Date.now();
    const state = token._runnerState ?? {};
    token._runnerState = state;

    const highWindowMs = Number.isFinite(cfg.highWindowMs) ? cfg.highWindowMs : 12_000;
    const safeDrawdownPct = Number.isFinite(cfg.safeDrawdownPct) ? cfg.safeDrawdownPct : 0.2;
    const higherLowDelta = Number.isFinite(cfg.higherLowDeltaPct) ? cfg.higherLowDeltaPct : 0.02;
    const recoverPct = Number.isFinite(cfg.recoverPct) ? cfg.recoverPct : 0.92;

    const holdersProxy = Number.isFinite(metrics8?.holdersProxy) ? metrics8.holdersProxy : null;
    if (holdersProxy !== null) {
      if (Number.isFinite(state.lastHoldersProxy)) {
        state.prevHoldersProxy = state.lastHoldersProxy;
      }
      if (
        state.prevHoldersProxy !== undefined &&
        Number.isFinite(state.prevHoldersProxy) &&
        holdersProxy > state.prevHoldersProxy
      ) {
        state.holdersIncreasing = (state.holdersIncreasing ?? 0) + 1;
      } else {
        state.holdersIncreasing = 0;
      }
      state.lastHoldersProxy = holdersProxy;
    }

    if (Number.isFinite(marketCap)) {
      if (
        !Number.isFinite(state.highMarketCap) ||
        marketCap > state.highMarketCap ||
        (Number.isFinite(state.highAt) && now - state.highAt > highWindowMs)
      ) {
        state.highMarketCap = marketCap;
        state.highAt = now;
        state.lowMarketCap = marketCap;
        state.lowAt = now;
        state.lowDrawdownPct = 0;
        state.previousLowDrawdown = null;
        state.higherLowAchieved = false;
        state.drawdownTrend = "flat";
        state.recoveryStartAt = null;
        state.recoveredAt = null;
      }
      const referenceHigh = Number.isFinite(state.highMarketCap) ? state.highMarketCap : 0;
      const drawdownPct =
        referenceHigh > 0 ? Math.max((referenceHigh - marketCap) / referenceHigh, 0) : 0;
      const lastDrawdown = Number.isFinite(state.lastDrawdownPct) ? state.lastDrawdownPct : null;
      let trend = state.drawdownTrend ?? "flat";
      if (lastDrawdown !== null) {
        if (drawdownPct > lastDrawdown) {
          trend = "rising";
        } else if (drawdownPct < lastDrawdown) {
          if (trend === "rising" && Number.isFinite(lastDrawdown)) {
            const prevLow = Number.isFinite(state.previousLowDrawdown)
              ? state.previousLowDrawdown
              : null;
            if (prevLow !== null && prevLow - lastDrawdown >= higherLowDelta) {
              state.higherLowAchieved = true;
            }
            state.previousLowDrawdown = lastDrawdown;
          }
          trend = "falling";
        }
      }
      state.drawdownTrend = trend;
      state.lastDrawdownPct = drawdownPct;

      if (drawdownPct > (state.lowDrawdownPct ?? 0)) {
        state.lowDrawdownPct = drawdownPct;
        state.lowMarketCap = marketCap;
        state.lowAt = now;
        if (Number.isFinite(state.floorMarketCap)) {
          state.prevFloorMarketCap = state.floorMarketCap;
        }
        state.floorMarketCap = marketCap;
      if (drawdownPct >= safeDrawdownPct && !state.recoveryStartAt) {
        state.recoveryStartAt = now;
        state.recoveredAt = null;
      }
    }

    const drawdownWithinSafe =
      Number.isFinite(state.lastDrawdownPct) &&
      state.lastDrawdownPct <= safeDrawdownPct;
    const positiveFlowReady =
      Number.isFinite(state.consecutivePositiveNetSol) &&
      state.consecutivePositiveNetSol >= (cfg.requiredPositiveStreak ?? 2);
    if (
      drawdownWithinSafe &&
      positiveFlowReady &&
      state.floorMarketCap &&
      (!state.recoveryStartAt || state.recoveredAt)
    ) {
      state.higherLowAchieved = true;
    }

      if (
        Number.isFinite(referenceHigh) &&
        Number.isFinite(recoverPct) &&
        referenceHigh > 0 &&
        marketCap >= referenceHigh * recoverPct
      ) {
        state.recoveredAt = now;
        state.recoveryStartAt = null;
      }
    }

    const positiveThreshold = Number.isFinite(cfg.netSolPositiveThreshold)
      ? cfg.netSolPositiveThreshold
      : 0.005;
    if (Number.isFinite(context.netSolPerSec) && context.netSolPerSec > positiveThreshold) {
      state.consecutivePositiveNetSol = (Number.isFinite(state.consecutivePositiveNetSol)
        ? state.consecutivePositiveNetSol
        : 0) + 1;
    } else {
      state.consecutivePositiveNetSol = 0;
    }

    const spikeThreshold = Number.isFinite(cfg.spikeNetSolThreshold) ? cfg.spikeNetSolThreshold : 0.02;
    if (Number.isFinite(context.netSolPerSec) && context.netSolPerSec >= spikeThreshold && spikeThreshold > 0) {
      state.lastSpikePositiveAt = now;
    }
    if (
      Number.isFinite(context.netSolPerSec) &&
      context.netSolPerSec <= -spikeThreshold &&
      Number.isFinite(state.lastSpikePositiveAt)
    ) {
      const cooldownMs = Number.isFinite(cfg.spikeCooldownMs) ? cfg.spikeCooldownMs : 6000;
      state.spikeCooldownUntil = now + cooldownMs;
    }

    const floorTolerance = Number.isFinite(cfg.floorTolerancePct) ? cfg.floorTolerancePct : 0.02;
    const floorLiftPct = Number.isFinite(cfg.floorLiftPct) ? cfg.floorLiftPct : 0.07;
    const floorCap = Number.isFinite(state.floorMarketCap) ? state.floorMarketCap : null;
    const prevFloorCap = Number.isFinite(state.prevFloorMarketCap) ? state.prevFloorMarketCap : null;
    const positiveNetSol = Number.isFinite(context.netSolPerSec) ? context.netSolPerSec > 0 : false;
    const holdersGrowing = Number.isFinite(state.holdersIncreasing)
      ? state.holdersIncreasing > 0
      : false;
    const nearFloor =
      floorCap !== null &&
      Number.isFinite(marketCap) &&
      marketCap >= floorCap * Math.max(0, 1 - floorTolerance);
    const floorLifted =
      floorCap !== null &&
      (prevFloorCap === null || floorCap >= prevFloorCap * (1 + floorLiftPct));

    if (
      state.spikeCooldownUntil &&
      positiveNetSol &&
      holdersGrowing &&
      nearFloor &&
      floorLifted
    ) {
      state.spikeCooldownUntil = null;
      state.cooldownLiftedAt = now;
    }

    // ---- RUNNER ENTRY WINDOW ----
    const entryWindowMs = cfg.entryWindowMs ?? 5000;
    const runnerReady =
      state.recoveredAt &&
      state.higherLowAchieved &&
      (state.consecutivePositiveNetSol ?? 0) >= (cfg.requiredPositiveStreak ?? 2) &&
      (!state.spikeCooldownUntil || now >= state.spikeCooldownUntil);

    if (runnerReady) {
      if (!state.entryArmed || !state.entryUntil || now > state.entryUntil) {
        state.entryArmed = true;
        state.entryArmedAt = now;
        state.entryUntil = now + entryWindowMs;
      }
    } else {
      state.entryArmed = false;
      state.entryArmedAt = null;
      state.entryUntil = null;
    }
    return state;
  }

  recordPositionMicroFall(position, tsMs, marketCap = null) {
    if (!position) return;
    const now = Number.isFinite(tsMs) ? tsMs : Date.now();
    const existingEvents = Number.isFinite(position.microFallEvents) ? position.microFallEvents : 0;
    position.microFallEvents = existingEvents + 1;
    if (!Number.isFinite(position.microFallFirstAt)) {
      position.microFallFirstAt = now;
    }
    position.microFallLastAt = now;
    if (!Number.isFinite(position.microFallReferenceMarketCap)) {
      const reference = Number.isFinite(marketCap)
        ? marketCap
        : Number.isFinite(position.entryPriceProxy)
          ? position.entryPriceProxy
          : null;
      if (Number.isFinite(reference)) {
        position.microFallReferenceMarketCap = reference;
      }
    }
  }

  logMicroFallDump(token, inactiveMs, marketCap) {
    const micro = token._microFall;
    if (!micro || micro.state !== "active") return;
    micro.state = "dumped";
    log("microfall.dump", {
      mint: token.mint,
      drawdown: micro.drawdown,
      inactiveMs,
      marketCap,
    });
    this.dropToken(token, "microfall_dump", {
      inactiveMs,
      marketCap,
      drawdown: micro.drawdown,
    });
  }

  shouldBlockEntryForMicroFall(micro, metrics8, token) {
    const windowMs = DecisionConfig.microWindowMs ?? 8000;
    if (!micro) {
      const observedAt =
        Number(token?.observeStart) ||
        Number(token?.lastActivityAt) ||
        Number(token?.lastSnapshot?.tsMs) ||
        null;
      if (Number.isFinite(observedAt)) {
        const sinceObserved = Date.now() - observedAt;
        if (sinceObserved < windowMs) {
          return {
            reason: "entry_wait_initial_window",
            delayMs: Math.max(windowMs - sinceObserved, 1200),
          };
        }
      }
      return null;
    }
    if (micro.state === "active" || micro.state === "dumped") {
      return { reason: "microfall_active", delayMs: windowMs };
    }
    if (micro.state === "recovered") {
      const recoveredAt = Number(micro.recoveredAt ?? 0);
      const sinceRecovery = Number.isFinite(recoveredAt) ? Date.now() - recoveredAt : Number.MAX_SAFE_INTEGER;
      if (!Number.isFinite(sinceRecovery) || sinceRecovery < windowMs) {
        const remaining = Math.max(windowMs - sinceRecovery, 0);
        return {
          reason: "microfall_recover_wait",
          delayMs: Math.max(remaining, 1200),
        };
      }
      const holdersNow = Number(metrics8?.holdersProxy ?? metrics8?.uniqueNonDev ?? 0);
      const holdersAtDrop = Number.isFinite(micro.holdersAtDrop) ? micro.holdersAtDrop : null;
      if (Number.isFinite(holdersAtDrop) && Number.isFinite(holdersNow) && holdersNow <= holdersAtDrop) {
        return {
          reason: "microfall_holders_not_recovered",
          delayMs: Math.max(windowMs, 1200),
        };
      }
      const deltaMcap = Number(metrics8?.deltaMcap ?? 0);
      const deltaCurve = Number(metrics8?.deltaCurve ?? 0);
      const minDelta = DecisionConfig.microThresholds.deltaMcap ?? 0.15;
      if (deltaMcap < minDelta && deltaCurve < (DecisionConfig.microThresholds.deltaCurve ?? 0.2)) {
        return {
          reason: "microfall_delta_not_positive",
          delayMs: Math.max(windowMs, 1200),
        };
      }
    }
    return null;
  }

  getTokenLastActivity(token) {
    return (
      token.lastActivityAt ??
      token.lastSnapshot?.tsMs ??
      token.metrics?.metrics8?.lastTradeAt ??
      token.observeStart ??
      null
    );
  }

  purgeInactiveTokens() {
    const threshold = this.inactivityThreshold;
    if (!threshold || threshold <= 0) return;
    const now = Date.now();
    for (const token of this.store.all()) {
      if (token.position) continue;
      if (token._tradeUnsubscribed) continue;
      const lastActive = this.getTokenLastActivity(token);
      if (lastActive === null) continue;
      if (now - lastActive < threshold) continue;
      this.clearSubscription(token.mint);
      token._tradeUnsubscribed = true;
      this.logMicroFallDump(token, now - lastActive, token.metrics?.metrics25?.marketCap ?? null);
      this.dropToken(token, "inactivity", {
        inactiveMs: now - lastActive,
        marketCap: token.metrics?.metrics25?.marketCap ?? null,
      });
      log("token.unsubscribe", { mint: token.mint, inactiveMs: now - lastActive });
    }
  }

  hasBondingCurvePayload(payload) {
    const tokensInPool = Number.isFinite(Number(payload?.tokensInPool)) ? Number(payload.tokensInPool) : null;
    const vTokens = Number.isFinite(Number(payload?.vTokensInBondingCurve)) ? Number(payload.vTokensInBondingCurve) : null;
    const vSol = Number.isFinite(Number(payload?.vSolInBondingCurve)) ? Number(payload.vSolInBondingCurve) : null;
    return (
      vTokens !== null ||
      vSol !== null ||
      tokensInPool !== null ||
      Boolean(payload?.bondingCurveKey)
    );
  }

  isSimplifiedEntryCandidate(payload, token) {
    const pool = normalizePoolName(payload.pool ?? token?.pool);
    if (pool === "bonk") return true;
    const txType = String(payload.txType ?? "").trim().toLowerCase();
    if (txType !== "sell") return false;
    const solAmount = Number.isFinite(payload.solAmount) ? payload.solAmount : null;
    if (solAmount !== 0) return false;
    if (this.hasBondingCurvePayload(payload)) return false;
    return true;
  }

  isSimplifiedEntryReady(payload, token, metrics8, metrics25) {
    const marketCapReading = this.getMarketCapReading(payload, metrics25, metrics8);
    if (!Number.isFinite(marketCapReading)) return false;
    if (
      !this.evaluateMarketCapGate(marketCapReading, {
        skipAboveMax: Boolean(token?._initialMarketCapCheckPassed),
      }).ok
    )
      return false;
    const micro = token._microFall;
    if (micro && (micro.state === "active" || micro.state === "dumped")) return false;
    const recentEvents = metrics8?.events ?? 0;
    if (recentEvents < DecisionConfig.microThresholds.events) return false;
    const uniqueNonDev = metrics8?.uniqueNonDev ?? 0;
    if (uniqueNonDev < DecisionConfig.microThresholds.uniqueNonDev) return false;
    return true;
  }

  async handleEntry(mint) {
    const token = this.store.get(mint);
    if (!token) {
      this.pendingEntryMints.delete(mint);
      return;
    }
    if (token._hasTraded) {
      this.pendingEntryMints.delete(mint);
      return;
    }
    if (token.state !== "ENTRY_READY") {
      this.pendingEntryMints.delete(mint);
      return;
    }
    if (token._entryPending) {
      this.pendingEntryMints.delete(mint);
      return;
    }
    if (token.position?.entrySubmittedAt && !token.position.entryConfirmed) {
      this.pendingEntryMints.delete(mint);
      return;
    }
    const walletBalanceBeforeEntry = this.ledger.getBalance(mint, this.walletPublicKey);
    const walletHoldingsBeforeEntry = this.ledger.getWalletHoldings(this.walletPublicKey);
    token._entryPending = true;
    token._hasTraded = true;
    token.position = {
      entrySubmittedAt: Date.now(),
      entrySol: config.trading.entrySol,
      entryConfirmed: false,
      entryTokenQty: token._pendingEntryTokenQty ?? null,
      soldTokenQty: 0,
      microFallEvents: 0,
      microFallFirstAt: null,
      microFallLastAt: null,
      microFallReferenceMarketCap: null,
    };
    try {
      token.entryInFlight = true;
      const signature = await this.trader.executeTrade(
        mint,
        config.trading.entrySol,
        "buy",
      );
      const price = token.metrics?.metrics25?.marketCap ?? 0;
      const currentHolders =
        Number.isFinite(token.metrics?.metrics8?.holdersProxy)
          ? token.metrics.metrics8.holdersProxy
          : null;
      const position = {
        entryAt: Date.now(),
        entryPriceProxy: price,
        peakPriceProxy: price,
        amountSol: config.trading.entrySol,
        signature,
        entryTokenQty: token.position?.entryTokenQty ?? null,
        soldTokenQty: 0,
        entrySubmittedAt: token.position?.entrySubmittedAt ?? Date.now(),
        entrySol: config.trading.entrySol,
        entryConfirmed: true,
        entryTxSig: signature,
        microFallEvents: token.position?.microFallEvents ?? 0,
        microFallFirstAt: token.position?.microFallFirstAt ?? null,
        microFallLastAt: token.position?.microFallLastAt ?? null,
        microFallReferenceMarketCap: token.position?.microFallReferenceMarketCap ?? null,
        entryHoldersProxy: currentHolders,
        previousHolderProxy: currentHolders,
      };
      position.exitLevels = DecisionEngine.computeExitLevels({ position });
      token.position = position;
      token._entryCooldownUntil = null;
      token._pendingEntryTokenQty = null;
      log("token.enter", {
        mint,
        signature,
        entrySol: position.entrySol,
        entryTokenQty: position.entryTokenQty ?? null,
      });
      const entryNotes = `amountSol:${config.trading.entrySol}${
        Number.isFinite(position.entryTokenQty) ? `,tokens:${position.entryTokenQty}` : ""
      }`;
      logPositionHistory({
        action: "ENTRY",
        mint,
        name: token.name ?? token.metadata?.name ?? null,
        entryPrice: position.entryPriceProxy ?? null,
        signature,
        notes: entryNotes,
      });
      const walletBalanceAfterEntry = this.ledger.getBalance(mint, this.walletPublicKey);
      const walletHoldingsAfterEntry = this.ledger.getWalletHoldings(this.walletPublicKey);
      const holdingsDiff = (() => {
        const beforeMap = new Map(walletHoldingsBeforeEntry.map((entry) => [entry.mint, entry.balance]));
        const afterMap = new Map(walletHoldingsAfterEntry.map((entry) => [entry.mint, entry.balance]));
        const allMints = new Set([
          ...beforeMap.keys(),
          ...afterMap.keys(),
          mint,
        ]);
        const diffs = [];
        for (const tokenMint of allMints) {
          const before = beforeMap.get(tokenMint) ?? 0;
          const after = afterMap.get(tokenMint) ?? 0;
          if (before !== after) {
            diffs.push({ mint: tokenMint, before, after });
          }
        }
        return diffs;
      })();
      log("wallet.balance.check", {
        mint,
        before: walletBalanceBeforeEntry,
        after: walletBalanceAfterEntry,
        delta: walletBalanceAfterEntry - walletBalanceBeforeEntry,
      });
      log("wallet.holdings.check", {
        mint,
        before: walletHoldingsBeforeEntry,
        after: walletHoldingsAfterEntry,
        changed: holdingsDiff,
      });
      const entryStateBefore = token.state;
      log("trade.entry.success", {
        mint,
        entrySol: position.entrySol,
        entryTokenQty: position.entryTokenQty ?? null,
        signature,
      });
      this.updateTokenState(
        token,
        token.decisions.slice(-1)[0] ?? { decision: "ENTRY" },
        token.metrics?.metrics8 ?? {},
        Date.now(),
      );
      this.printOpenPositions();
      logSessionEntry({
        mint,
        signature,
        entrySol: position.entrySol,
        entryTokenQty: position.entryTokenQty ?? null,
        walletDelta: walletBalanceAfterEntry - walletBalanceBeforeEntry,
        holdingsDiff,
        stateBefore: entryStateBefore,
        stateAfter: token.state,
      });
      logWalletSessionEntry({
        mint,
        signature,
        entrySol: position.entrySol,
        entryTokenQty: position.entryTokenQty ?? null,
        walletDelta: walletBalanceAfterEntry - walletBalanceBeforeEntry,
        holdingsDiff,
        stateBefore: entryStateBefore,
        stateAfter: token.state,
      });
    } catch (error) {
      log("trade.error", { mint, error: error.message });
      token.position = null;
      token._pendingEntryTokenQty = null;
      this.dropToken(token, "entry_failed", {
        error: error.message,
      });
    } finally {
      token._entryPending = false;
      this.pendingEntryMints.delete(mint);
      token.entryInFlight = false;
      if (this.entryReadyLock === mint) {
        this.entryReadyLock = null;
      }
    }
  }

  async handleExit(mint) {
    const token = this.store.get(mint);
    if (!token?.position) return;
    if (token.position.exiting || token._exitPending) return;
    token._exitPending = true;
    token.position.exiting = true;
    token.position.exitAttemptAt = Date.now();
    const position = token.position;
    const entryTokenQty = position.entryTokenQty ?? null;
    try {
      const walletBalance = this.ledger.getBalance(mint, this.walletPublicKey);
      if (!Number.isFinite(walletBalance) || walletBalance <= 0) {
        log("exit.skip", {
          mint,
          reason: "zero_wallet_balance",
          entryTokenQty,
        });
        const metrics = token.metrics?.metrics25 ?? token.metrics?.metrics8 ?? null;
        this.completePositionClosure(token, metrics, {
          reason: "zero_balance",
        });
        return;
      }
      log("trade.exit.attempt", {
        mint,
        tokenAmount: walletBalance,
        entryTokenQty,
      });
      const signature = await this.trader.executeTrade(mint, null, "sell", {
        tokenAmount: walletBalance,
      });
      log("trade.exit.success", {
        mint,
        tokenAmount: walletBalance,
        entryTokenQty,
        signature,
      });
      const metrics = token.metrics?.metrics25 ?? token.metrics?.metrics8 ?? null;
      this.completePositionClosure(token, metrics, {
        signature,
        reason: "sell",
        notes: "sell",
      });
    } catch (error) {
      log("exit.failed", {
        mint,
        error: error.message,
        attemptAt: token.position.exitAttemptAt,
      });
      token.position.exitRetryAt = Date.now() + 5000;
      token.position.exiting = false;
    } finally {
      token._exitPending = false;
    }
  }

  getOpenPositionCount() {
    let count = 0;
    for (const token of this.store.all()) {
      if (token.position) {
        count += 1;
      }
    }
    return count;
  }

  printOpenPositions(force = false) {
    const now = Date.now();
    if (!force && this.lastPositionLogAt && now - this.lastPositionLogAt < this.positionLogThrottleMs) {
      return;
    }
    this.lastPositionLogAt = now;
    const positions = [];
    for (const token of this.store.all()) {
      const position = token.position;
      if (!position) continue;
      const metrics = token.metrics?.metrics25 ?? token.metrics?.metrics8 ?? {};
      const currentPrice = DecisionEngine.priceProxy(metrics);
      const entryPrice = position.entryPriceProxy ?? null;
      const pnlPct = DecisionEngine.computeReturnPct(currentPrice, entryPrice);
      const exitLevels =
        position.exitLevels ?? DecisionEngine.computeExitLevels({ position });
      positions.push({
        mint: token.mint,
        name: token.name ?? token.metadata?.name ?? null,
        state: token.state ?? null,
        entryPrice: entryPrice ?? null,
        entryTokens: position.entryTokenQty ?? null,
        currentPrice: Number.isFinite(currentPrice) ? currentPrice : null,
        pnlPct: Number.isFinite(pnlPct) ? pnlPct : null,
        levels: exitLevels,
      });
    }
    if (!positions.length) {
      log("open_positions", { positions: "none" });
      return;
    }
    log("open_positions", { positions, count: positions.length });
  }

}
