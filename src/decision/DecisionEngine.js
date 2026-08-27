import config from "../config.js";
import { DecisionConfig, ENTRY_REASONS, GROWTH_STATES } from "./DecisionConfig.js";

const computeGrowthState = (metrics8s) => {
  const score = [];
  if ((metrics8s.deltaMcap ?? 0) > 0) score.push("mcap");
  if ((metrics8s.deltaCurve ?? 0) > 0) score.push("curve");
  if ((metrics8s.uniqueNonDev ?? 0) >= DecisionConfig.microThresholds.uniqueNonDev) score.push("tribe");
  if ((metrics8s.gradient?.mcapSlope ?? 0) > 0) score.push("slope_mcap");
  if ((metrics8s.gradient?.curveSlope ?? 0) > 0) score.push("slope_curve");
  // prebonded: 3/5 segnali è già growth
  if (score.length >= 3) return GROWTH_STATES.GROWING;
  if (score.length <= 2) return GROWTH_STATES.NOT_GROWING;
  return GROWTH_STATES.HOLDING;
};

const evaluateHolderGate = (metrics8s, topHolderShare, devSellState, options = {}) => {
  const holdersProxy = metrics8s?.holdersProxy ?? 0;
  const resolvedHoldersProxy =
    Number.isFinite(options.resolvedHoldersProxy)
      ? options.resolvedHoldersProxy
      : Number.isFinite(metrics8s?.resolved?.holdersProxy)
        ? metrics8s.resolved.holdersProxy
        : holdersProxy;
  const fallbackHolders = Math.max(
    resolvedHoldersProxy,
    Number.isFinite(metrics8s?.uniqueNonDev) ? metrics8s.uniqueNonDev : 0,
  );
  const minProxy = config.decision.gates.holdersProxyMin ?? 12;
  const maxSharePctBase = (config.decision.gates.maxHolderSharePct ?? 65) / 100;
  const maxSharePctRelaxed = (config.decision.gates.maxHolderSharePctRelaxed ?? 85) / 100;
  const maxSharePctHard = (config.decision.gates.maxHolderSharePctHard ?? 92) / 100;
  const minForShare = config.decision.gates.minHoldersForShare ?? 120;
  const holdersReliable = holdersProxy >= minForShare && resolvedHoldersProxy >= minForShare;
  const ignoreDevSell = Boolean(options.ignoreDevSell);
  const devSellWindowMs = Number((config.decision.gates.earlySell ?? {}).devSellWindowMs ?? 8000);
  const referenceNow = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const devSold =
    !ignoreDevSell &&
    Boolean(devSellState?.lastSellAt) &&
    !devSellState?.absorbed &&
    referenceNow - devSellState.lastSellAt <= devSellWindowMs;
  const allowHighHolderShare = Boolean(options.allowHighHolderShare) || !holdersReliable;
  const hasHolderProxy = holdersProxy > 0;
  if (hasHolderProxy && holdersProxy < minProxy) {
    return { passed: false, reason: "holders_proxy", holdersProxy, topHolderShare, devSold };
  }
  if (holdersReliable) {
    const effectiveMax = allowHighHolderShare ? Math.max(maxSharePctBase, maxSharePctRelaxed) : maxSharePctBase;
    if (topHolderShare > maxSharePctHard) {
      return {
        passed: false,
        reason: "holder_share_hard",
        holdersProxy,
        topHolderShare,
        devSold,
        maxAllowed: maxSharePctHard,
      };
    }
    if (topHolderShare > effectiveMax) {
      return {
        passed: false,
        reason: "holder_share",
        holdersProxy,
        topHolderShare,
        devSold,
        maxAllowed: effectiveMax,
      };
    }
  }
  if (devSold) {
    return {
      passed: false,
      reason: "dev_sell",
      holdersProxy,
      topHolderShare,
      devSold,
      allowHighHolderShare,
      holdersReliable,
      resolvedHolders: fallbackHolders,
    };
  }
  return {
    passed: true,
    reason: "ok",
    holdersProxy,
    topHolderShare,
    devSold,
    allowHighHolderShare,
    holdersReliable,
    resolvedHolders: fallbackHolders,
  };
};

const evaluateVelocityGate = (metrics25s, netSolPerSec) => {
  const windowSec = Math.max(DecisionConfig.watchWindowMs / 1000, 1);
  const buysPerSec = (metrics25s?.events ?? 0) / windowSec;
  const uniquePerSec = (metrics25s?.uniqueNonDev ?? 0) / windowSec;
  const netSol = Number.isFinite(netSolPerSec) ? netSolPerSec : 0;
  const velocityConfig = (config?.decision?.gates?.velocity) ?? {};
  const signals = [
    { name: "buy_rate", passed: buysPerSec >= (velocityConfig.buyRatePerSec ?? 1) },
    { name: "unique_rate", passed: uniquePerSec >= (velocityConfig.uniqueRatePerSec ?? 0.5) },
    { name: "net_sol_rate", passed: netSol >= (velocityConfig.netSolRatePerSec ?? 0.05) },
  ];
  const passCount = signals.filter((signal) => signal.passed).length;
  const required = velocityConfig.requiredPasses ?? 2;
  if (passCount >= required) {
    return {
      passed: true,
      reason: null,
      buysPerSec,
      uniquePerSec,
      netSolPerSec: netSol,
      passCount,
      required,
    };
  }
  const failed = signals.filter((signal) => !signal.passed).map((signal) => signal.name).join(",");
  return {
    passed: false,
    reason: `velocity_${failed || "slow"}`,
    buysPerSec,
    uniquePerSec,
    netSolPerSec: netSol,
    passCount,
    required,
  };
};

const evaluateEarlySellGate = (context = {}, options = {}) => {
  const earlyConfig = config.decision.gates.earlySell ?? {};
  const netSolPerSec = Number.isFinite(context.netSolPerSec) ? context.netSolPerSec : 0;
  const topHolderShare = Number.isFinite(context.topHolderShare) ? context.topHolderShare : 0;
  const devSellState = context.devSellState ?? context.devSell ?? null;
  const ignoreDevSell = Boolean(options.ignoreDevSell);
  const holdersReliable = Boolean(options.holdersReliable);
  const allowHighHolderShare = Boolean(options.allowHighHolderShare) || !holdersReliable;
  const devSellActive = Boolean(devSellState?.lastSellAt) && !devSellState?.absorbed;
  const netSolMin = Number(earlyConfig.netSolPerSecMin ?? 0);
  const netSolEps = Number(earlyConfig.netSolEps ?? 0.002);
  const blockFallback =
    Number.isFinite(netSolMin) && Number.isFinite(netSolEps) ? netSolMin - netSolEps : null;
  const netSolBlockBelow =
    Number.isFinite(earlyConfig.netSolBlockBelow)
      ? Number(earlyConfig.netSolBlockBelow)
      : Number.isFinite(blockFallback)
        ? blockFallback
        : -0.05;
  const devSellBlocking = devSellActive && !ignoreDevSell && netSolPerSec < netSolBlockBelow;
  const maxShare =
    Number((earlyConfig.maxHolderSharePct ?? earlyConfig.maxTopHolderSharePct ?? 80) / 100);
  const holderShareViolation = holdersReliable && !allowHighHolderShare && topHolderShare > maxShare;
  const blocked = devSellBlocking || holderShareViolation;
  const reason = devSellBlocking ? "early_dev_sell" : holderShareViolation ? "early_holder_share" : null;
  return {
    blocked,
    reason,
    netSolPerSec,
    topHolderShare,
    devSellActive,
    holderShareViolation,
    netSolBlockBelow,
  };
};

const evaluateMicroFallHold = (microFall, metrics8s, metrics25s, context = {}) => {
  if (!microFall || microFall.state !== "active") return { hold: false, reason: null };
  const holdersNow = Number.isFinite(metrics8s?.holdersProxy) ? Number(metrics8s.holdersProxy) : null;
  const holdersAtDrop =
    Number.isFinite(microFall.holdersAtDrop) ? Number(microFall.holdersAtDrop) : null;
  const holdersRising =
    holdersAtDrop !== null && holdersNow !== null && holdersNow > holdersAtDrop;
  const deltaRecovery =
    (metrics8s?.deltaMcap ?? 0) >= 0 || (metrics25s?.deltaMcap ?? 0) >= 0;
  const slopeRecovery =
    (metrics8s?.gradient?.mcapSlope ?? 0) > 0 || (metrics25s?.gradient?.mcapSlope ?? 0) > 0;
  if (holdersRising) {
    return { hold: true, reason: "holders_increasing" };
  }
  if (deltaRecovery || slopeRecovery) {
    return { hold: true, reason: "recovery_signal" };
  }
  return { hold: false, reason: null };
};

export const shouldEnter = (state, metrics8s, metrics25s, context = {}) => {
  const ignoreCurve = false;
  const microPassed = metrics8s
    ? metrics8s.events >= DecisionConfig.microThresholds.events &&
      metrics8s.uniqueNonDev >= DecisionConfig.microThresholds.uniqueNonDev
    : false;
  const watchPassed = metrics25s
    ? metrics25s.events >= DecisionConfig.watchThresholds.events &&
      metrics25s.uniqueNonDev >= DecisionConfig.watchThresholds.uniqueNonDev
    : false;
  const growthState = computeGrowthState(metrics8s || {});
  const rawHoldersProxy = metrics8s?.holdersProxy ?? 0;
  const fallbackHoldersProxy =
    rawHoldersProxy > 0
      ? rawHoldersProxy
      : Math.max(metrics8s?.uniqueNonDev ?? 0, 0);
  const minForShare = config.decision.gates.minHoldersForShare ?? 20;
  const holdersReliable = fallbackHoldersProxy >= minForShare;
  const velocityGate = evaluateVelocityGate(metrics25s || {}, context.netSolPerSec ?? 0);
  const strongVelocity = Boolean(velocityGate?.passed);
  const contextAllowHigh = context.allowHighHolderShare;
  const allowHighHolderShare =
    contextAllowHigh ??
    (Boolean(context.growthEntryAllowHolderShare) ||
      !holdersReliable ||
      (growthState === GROWTH_STATES.GROWING && strongVelocity));
  const holderGate = evaluateHolderGate(
    metrics8s || {},
    context.topHolderShare ?? 0,
    state.devSell,
    {
      allowHighHolderShare,
      ignoreDevSell: Boolean(context.growthEntryIgnoreDevSell),
      resolvedHoldersProxy: fallbackHoldersProxy,
      holdersReliable,
      nowMs: context.eventTs,
    },
  );
  const earlyGate = evaluateEarlySellGate(
    {
      netSolPerSec: context.netSolPerSec,
      topHolderShare: context.topHolderShare,
      devSellState: state.devSell,
    },
    {
      allowHighHolderShare,
      ignoreDevSell: Boolean(context.growthEntryIgnoreDevSell),
      holdersReliable,
    },
  );
  const runnerGate = evaluateRunnerGate(context.runner ?? null, context);
  const gatesPassed =
    holderGate.passed && velocityGate.passed && !earlyGate.blocked && runnerGate.allow;
  const ready = (microPassed || watchPassed) && gatesPassed && growthState === GROWTH_STATES.GROWING;
  let failureReason = null;
  if (!holderGate.passed) failureReason = holderGate.reason;
  else if (!velocityGate.passed) failureReason = velocityGate.reason;
  else if (earlyGate.blocked) failureReason = earlyGate.reason;
  else if (!runnerGate.allow) failureReason = runnerGate.reason;
  else if (growthState !== GROWTH_STATES.GROWING) failureReason = "growth_state";
  else if (!microPassed && !watchPassed) failureReason = "signals";
  const gateTrace = {
    holdersProxy: holderGate.holdersProxy,
    resolvedHoldersProxy: holderGate.resolvedHolders ?? holderGate.holdersProxy,
    holdersReliable: Boolean(holderGate.holdersReliable),
    topHolderShare: holderGate.topHolderShare,
    holderGatePassed: holderGate.passed,
    growthEntry: {
      allowHighHolderShare,
      ignoreDevSell: Boolean(context.growthEntryIgnoreDevSell),
      debug: context.growthEntryDebug ?? null,
    },
    velocity: {
      buysPerSec: velocityGate.buysPerSec,
      uniqueBuyersPerSec: velocityGate.uniquePerSec,
      netSolPerSec: velocityGate.netSolPerSec,
      passCount: velocityGate.passCount,
      requiredPasses: velocityGate.required,
      passed: velocityGate.passed,
    },
    earlySell: {
      blocked: earlyGate.blocked,
      reason: earlyGate.reason,
      netSolPerSec: earlyGate.netSolPerSec,
      topHolderShare: earlyGate.topHolderShare,
      bypassedHolderShare:
        allowHighHolderShare && earlyGate.reason === "early_holder_share",
      devSellActive: Boolean(earlyGate.devSellActive),
    },
    runner: runnerGate,
    netSolPerSec: context.netSolPerSec,
    gateWindowMs: context.gateWindowMs,
  };
  return { ready, growthState, gateTrace, failureReason };
};

export const priceProxy = (metrics) => {
  if (Number.isFinite(metrics.marketCapSol)) return metrics.marketCapSol;
  if (Number.isFinite(metrics.vSol)) {
    const vTokens = Math.max(metrics.vTokens ?? 0, 1);
    return metrics.vSol / vTokens;
  }
  return null;
};

const evaluateRunnerGate = (runnerState, context = {}) => {
  const now = context.now ?? (Number.isFinite(context.eventTs) ? context.eventTs : Date.now());
  if (!runnerState) return { allow: true };
  const cfg = config.decision.runner ?? {};
  if (runnerState.spikeCooldownUntil && now < runnerState.spikeCooldownUntil) {
    return { allow: false, reason: "runner_spike_cooldown" };
  }
  const drawdownPct = Number.isFinite(runnerState.lastDrawdownPct) ? runnerState.lastDrawdownPct : 0;
  const rejectPct = Number.isFinite(cfg.rejectDrawdownPct) ? cfg.rejectDrawdownPct : 0.35;
  if (rejectPct > 0 && drawdownPct >= rejectPct) {
    return { allow: false, reason: "runner_drawdown_reject", drawdownPct };
  }
  if (runnerState.entryArmed && Number.isFinite(runnerState.entryUntil) && now <= runnerState.entryUntil) {
    const flowOk = (context.netSolPerSec ?? 0) >= (cfg.netSolPositiveThreshold ?? 0);
    const secondLegOk = Boolean(runnerState.recoveredAt) || Boolean(runnerState.recoveryStartAt && runnerState.higherLowAchieved);
    const floorOk = Boolean(runnerState.floorMarketCap && runnerState.floorMarketCap > 0);
    if (flowOk && secondLegOk && floorOk) {
      return { allow: true, reason: "runner_entry_window", drawdownPct };
    }
    return { allow: false, reason: "runner_entry_window_not_ready", drawdownPct };
  }
  const safePct = Number.isFinite(cfg.safeDrawdownPct) ? cfg.safeDrawdownPct : 0.2;
  if (drawdownPct > safePct) {
    return { allow: false, reason: "runner_drawdown_high", drawdownPct };
  }
  const recoveryWindow = Number.isFinite(cfg.recoverWindowMs) ? cfg.recoverWindowMs : 9000;
  if (Number.isFinite(runnerState.recoveryStartAt)) {
    if (
      !Number.isFinite(runnerState.recoveredAt) ||
      runnerState.recoveredAt < runnerState.recoveryStartAt ||
      now - runnerState.recoveredAt > recoveryWindow
    ) {
      return { allow: false, reason: "runner_reclaim", drawdownPct };
    }
  }
  if (!runnerState.higherLowAchieved) {
    return { allow: false, reason: "runner_higher_low", drawdownPct };
  }
  const floorCap = Number.isFinite(runnerState.floorMarketCap) ? runnerState.floorMarketCap : null;
  const floorTolerance = Number.isFinite(cfg.floorTolerancePct) ? cfg.floorTolerancePct : 0.02;
  const marketCapNow = Number.isFinite(context.marketCap) ? context.marketCap : null;
  if (
    floorCap &&
    marketCapNow !== null &&
    marketCapNow < floorCap * Math.max(0, 1 - floorTolerance)
  ) {
    return { allow: false, reason: "runner_floor_pullback", drawdownPct };
  }
  const prevFloor = Number.isFinite(runnerState.prevFloorMarketCap)
    ? runnerState.prevFloorMarketCap
    : null;
  const floorLiftPct = Number.isFinite(cfg.floorLiftPct) ? cfg.floorLiftPct : 0.07;
  if (prevFloor && Number.isFinite(floorCap)) {
    if (floorCap < prevFloor * (1 + floorLiftPct)) {
      return { allow: false, reason: "runner_floor_not_lifted", drawdownPct };
    }
  }
  const deltaMcap = Number.isFinite(context.metrics8?.deltaMcap)
    ? context.metrics8.deltaMcap
    : Number.isFinite(context.metrics25?.deltaMcap)
      ? context.metrics25.deltaMcap
      : 0;
  if (deltaMcap <= 0) {
    return { allow: false, reason: "runner_delta_nonpositive", drawdownPct };
  }
  const holdersNow = Number.isFinite(context.metrics8?.holdersProxy)
    ? context.metrics8.holdersProxy
    : null;
  if (
    holdersNow !== null &&
    Number.isFinite(runnerState.prevHoldersProxy) &&
    holdersNow <= runnerState.prevHoldersProxy
  ) {
    return { allow: false, reason: "runner_holders_not_increasing", drawdownPct };
  }
  const streak = Number.isFinite(runnerState.consecutivePositiveNetSol)
    ? runnerState.consecutivePositiveNetSol
    : 0;
  const requiredStreak = Number.isFinite(cfg.requiredPositiveStreak) ? cfg.requiredPositiveStreak : 2;
  if (streak < requiredStreak) {
    return { allow: false, reason: "runner_buypressure", drawdownPct };
  }
  return { allow: true, reason: null, drawdownPct };
};

export const computeReturnPct = (current, entry) => {
  if (!entry || entry === 0) return null;
  return (current - entry) / entry;
};

const computeMomentumTakeProfitPct = (basePct, exitConfig = {}, context = {}) => {
  const momentum = exitConfig.momentum ?? {};
  const netSolPerSec = Math.max(Number(context.netSolPerSec ?? 0), 0);
  const threshold = Number(momentum.netSolPerSecThreshold ?? 0);
  if (netSolPerSec <= threshold || basePct <= 0) {
    return basePct;
  }
  const scale = Math.min(Math.max(Number(momentum.netSolPerSecScale ?? 0.3), Number.EPSILON), Number.MAX_VALUE);
  const maxBoost = Number(momentum.maxBoostPct ?? 0.5);
  if (maxBoost <= 0) {
    return basePct;
  }
  const excess = netSolPerSec - threshold;
  const factor = Math.min(excess / scale, 1);
  return basePct * (1 + maxBoost * factor);
};

export const computeExitLevels = (state) => {
  const entryPrice = state.position?.entryPriceProxy || 1;
  const { takeProfitPct, stopLossPct, trailingActivationPct, trailingStopPct } = config.decision.exit;
  return {
    tp: entryPrice * (1 + takeProfitPct),
    sl: entryPrice * (1 - stopLossPct),
    trailing: {
      activation: entryPrice * (1 + trailingActivationPct),
      stop: trailingStopPct,
    },
  };
};

export const shouldExit = (state, metrics8s, metrics25s, context = {}) => {
  const levels = computeExitLevels(state);
  if (!state.position?.entryConfirmed) {
    return {
      exit: false,
      reason: null,
      levels,
      microHoldPrevented: false,
      microHoldReason: null,
    };
  }
  const now = Date.now();
  const priceNow = priceProxy(metrics8s) ?? priceProxy(metrics25s);
  const entryPrice = state.position?.entryPriceProxy;
  const returnPct = computeReturnPct(priceNow, entryPrice);
  const drawdown = state.position?.peakPriceProxy
    ? (state.position.peakPriceProxy - priceNow) / state.position.peakPriceProxy
    : 0;
  const ageSec = state.position ? (now - state.position.entryAt) / 1000 : 0;
  const exitConfig = config.decision.exit;
  const baseTpPct = exitConfig.takeProfitPct;
  const dynamicTpPct = computeMomentumTakeProfitPct(baseTpPct, exitConfig, context);
  if (Number.isFinite(entryPrice)) {
    levels.tp = entryPrice * (1 + dynamicTpPct);
  }

  const currentHolders =
    Number.isFinite(metrics25s?.holdersProxy) ? metrics25s.holdersProxy :
    Number.isFinite(metrics8s?.holdersProxy) ? metrics8s.holdersProxy :
    null;
  const position = state.position ?? {};
  let holderDelta = null;
  if (Number.isFinite(currentHolders)) {
    const lastHolderProxy =
      Number.isFinite(position.previousHolderProxy) ? position.previousHolderProxy : null;
    const entryHolderProxy =
      Number.isFinite(position.entryHoldersProxy) ? position.entryHoldersProxy : null;
    if (lastHolderProxy !== null) {
      holderDelta = currentHolders - lastHolderProxy;
    } else if (entryHolderProxy !== null) {
      holderDelta = currentHolders - entryHolderProxy;
    }
    position.previousHolderProxy = currentHolders;
  }
  const holderGrowthSinceEntry =
    Number.isFinite(currentHolders) && Number.isFinite(position.entryHoldersProxy)
      ? currentHolders - position.entryHoldersProxy
      : null;
  const should = {
    tp: returnPct !== null && returnPct >= dynamicTpPct,
    sl: returnPct !== null && returnPct <= -exitConfig.stopLossPct,
    trailing:
      returnPct !== null &&
      returnPct >= exitConfig.trailingActivationPct &&
      drawdown >= exitConfig.trailingStopPct,
    maxHold: ageSec >= exitConfig.maxHoldSeconds,
  };

  const holderDeclineWindowSec = 25;
  const holderDrop =
    ageSec >= holderDeclineWindowSec &&
    Number.isFinite(holderDelta) &&
    holderDelta < 0 &&
    Number.isFinite(metrics25s?.deltaMcap) &&
    metrics25s.deltaMcap < 0 &&
    (!Number.isFinite(holderGrowthSinceEntry) || holderGrowthSinceEntry <= 0);
  if (holderDrop) {
    should.holderDrop = true;
  }
  const microFallHold = evaluateMicroFallHold(context.microFall ?? null, metrics8s, metrics25s, context);
  let microHoldPrevented = false;
  let microHoldReason = null;
  if (microFallHold.hold && should.sl) {
    should.sl = false;
    microHoldPrevented = true;
    microHoldReason = microFallHold.reason;
  }
  let exit = Object.values(should).some(Boolean);
  let reason = Object.keys(should).find((key) => should[key]) || null;
  const microFallCfg = exitConfig.microFall ?? {};
  let microFallEvents = Number.isFinite(state.position?.microFallEvents)
    ? state.position.microFallEvents
    : 0;
  let microFallFirstAt = Number(state.position?.microFallFirstAt ?? null);
  let microFallLastAt = Number(state.position?.microFallLastAt ?? null);
  let microFallReference = Number(state.position?.microFallReferenceMarketCap ?? null);
  let microFallExposureMs =
    Number.isFinite(microFallFirstAt) && microFallFirstAt > 0 ? now - microFallFirstAt : 0;
  const microFallMinEvents = Number.isFinite(microFallCfg.minEvents) ? microFallCfg.minEvents : 2;
  const microFallMaxExposureMs = Number.isFinite(microFallCfg.maxExposureMs)
    ? microFallCfg.maxExposureMs
    : 25_000;
  const microFallMaxClusterGap = Number.isFinite(microFallCfg.maxClusterGapMs)
    ? microFallCfg.maxClusterGapMs
    : 10_000;
  const tolerancePct = Number.isFinite(microFallCfg.tolerancePct) ? microFallCfg.tolerancePct : 0.06;
  const referenceLimit =
    Number.isFinite(microFallReference) && Number.isFinite(tolerancePct)
      ? microFallReference * (1 + tolerancePct)
      : null;
  const regainedRange =
    Number.isFinite(referenceLimit) &&
    Number.isFinite(priceNow) &&
    priceNow > referenceLimit;
  if (regainedRange) {
    state.position.microFallEvents = 0;
    state.position.microFallFirstAt = null;
    state.position.microFallLastAt = null;
    state.position.microFallReferenceMarketCap = null;
    microFallEvents = 0;
    microFallFirstAt = null;
    microFallLastAt = null;
    microFallReference = null;
    microFallExposureMs = 0;
  }
  const microFallGapMs =
    Number.isFinite(microFallLastAt) && microFallLastAt > 0 ? now - microFallLastAt : Number.MAX_SAFE_INTEGER;
  const microFallRepeatTriggered =
    microFallEvents >= microFallMinEvents && microFallExposureMs >= microFallMaxExposureMs;
  const microFallClusterTriggered =
    microFallEvents >= microFallMinEvents && microFallGapMs <= microFallMaxClusterGap;
  if (microFallRepeatTriggered || microFallClusterTriggered) {
    exit = true;
    reason = microFallClusterTriggered ? "microfall_cluster" : "microfall_repeat";
  }
  return {
    exit,
    reason,
    levels,
    microHoldPrevented,
    microHoldReason,
  };
};

export const nextDecision = (state, metrics8s, metrics25s, context = {}) => {
  if (state.position) {
    const exit = shouldExit(state, metrics8s, metrics25s, context);
    if (exit.exit) {
      return {
        decision: "EXIT",
        reason: exit.reason,
        levels: exit.levels,
        microHoldPrevented: exit.microHoldPrevented,
        microHoldReason: exit.microHoldReason,
      };
    }
    return {
      decision: "HOLD",
      reason: "positioned",
      microHoldPrevented: exit.microHoldPrevented,
      microHoldReason: exit.microHoldReason,
    };
  }
  const enter = shouldEnter(state, metrics8s, metrics25s, context);
  if (enter.ready) {
    return {
      decision: "ENTRY",
      reason: ENTRY_REASONS.watch,
      levels: computeExitLevels(state),
      gateTrace: enter.gateTrace,
    };
  }
  const reasonKey = enter.failureReason ?? "waiting";
  return {
    decision: "RESCHEDULE",
    reason: `gate_${reasonKey}`,
    gateTrace: enter.gateTrace,
  };
};
