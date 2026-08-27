import process from "node:process";
import dotenv from "dotenv";

const loadEnv = (paths) => {
  for (const path of paths) {
    const result = dotenv.config({ path });
    if (result.error) {
      if (result.error.code === "ENOENT") continue;
      throw result.error;
    }
    return result.parsed ?? {};
  }
  return {};
};

const envPaths =
  process.env.NODE_ENV === "test" ? [".env.test", ".env"] : [".env"];
const env = loadEnv(envPaths);
const numeric = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};
const booleanString = (value, fallback) => {
  if (value === undefined || value === null) return fallback;
  const normalized = `${value}`.trim().toLowerCase();
  if (normalized === "true" || normalized === "false") return normalized;
  return fallback;
};
const commaList = (value, fallback) => {
  if (!value) return fallback;
  const list = value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return list.length ? list : fallback;
};
const defaultPoolList = ["pump"];
const tradingPoolList = commaList(env.TRADING_POOL, defaultPoolList) ?? defaultPoolList;

const config = {
  pumpPortal: {
    wsUrl: env.PUMP_PORTAL_WS_URL || "wss://pumpportal.fun/api/data",
    tradeApiUrl:
      env.PUMP_PORTAL_TRADE_API_URL ||
      env.PUMP_PORTAL_TRADE_LOCAL_URL ||
      "https://pumpportal.fun/api/trade",
    apiKey: env.PUMP_PORTAL_API_KEY || "",
  },
  rpc: {
    helius: env.HELIUS_RPC_URL || "https://rpc.helius.xyz/?api-key=205eadcb-f8cc-4edf-8ab5-232745b09404",
    quicknode: env.QUICKNODE_RPC_URL || "https://clean-young-fire.solana-mainnet.quiknode.pro/72364e825fa249293bd227260795d61e6b07ac0f/",
  },
  decision: {
    micro: {
      events: numeric(env.MICRO_EVENTS_8S, 20),
      uniques: numeric(env.MICRO_UNIQUE_8S, 12),
      holdersProxy: numeric(env.MICRO_HOLDERS_PROXY_8S, 10),
      deltaMcapMin: numeric(env.MICRO_DELTA_MCAP_MIN, 0.35),
      deltaCurveMin: numeric(env.MICRO_DELTA_CURVE_MIN, 0.45),
    },
    watch: {
      events: numeric(env.WATCH_EVENTS_25S, 50),
      uniques: numeric(env.WATCH_UNIQUE_25S, 24),
      holdersProxy: numeric(env.WATCH_HOLDERS_PROXY_25S, 18),
      deltaMcapMin: numeric(env.WATCH_DELTA_MCAP_MIN, 0.9),
      deltaCurveMin: numeric(env.WATCH_DELTA_CURVE_MIN, 1.0),
    },
    gates: {
      // Anti-rug senza RugCheck: basati su comportamento on-chain
      holdersProxyMin: numeric(env.GATE_HOLDERS_PROXY_MIN, 6),           // minimo per entrare
      maxHolderSharePct: numeric(env.GATE_MAX_HOLDER_SHARE_PCT, 65),        // base quando >= threshold holders
      maxHolderSharePctRelaxed: numeric(env.GATE_MAX_HOLDER_SHARE_PCT_RELAXED, 85),
      maxHolderSharePctHard: numeric(env.GATE_MAX_HOLDER_SHARE_PCT_HARD, 92),
      holderShareRelaxMaxHolders: numeric(env.GATE_HOLDER_SHARE_RELAX_HOLDERS, 60),
      minHoldersForShare: numeric(env.GATE_MIN_HOLDERS_FOR_SHARE, 120),     // minimo per considerare affidabile
      velocity: {
        buyRatePerSec: numeric(
          env.GATE_MIN_BUY_VELOCITY_PER_SEC ?? env.GATE_VELOCITY_BUY_RATE_PER_SEC,
          1.4,
        ),
        uniqueRatePerSec: numeric(
          env.GATE_MIN_UNIQUE_BUY_VELOCITY_PER_SEC ?? env.GATE_VELOCITY_UNIQUE_RATE_PER_SEC,
          0.6,
        ),
        netSolRatePerSec: numeric(env.GATE_VELOCITY_NET_SOL_RATE_PER_SEC, 0),
        requiredPasses: numeric(env.GATE_VELOCITY_REQUIRED_PASSES, 1),
      },
      earlySell: {
        windowMs: numeric(env.GATE_EARLY_SELL_WINDOW_MS, 2500),
        netSolPerSecMin: numeric(env.GATE_EARLY_SELL_NET_SOL_RATE_PER_SEC_MIN, 0.0),
        netSolEps: numeric(env.GATE_EARLY_SELL_NET_SOL_EPS, 0.002),
        maxTopHolderSharePct: numeric(env.GATE_EARLY_SELL_MAX_TOP_HOLDER_SHARE_PCT, 90),
        devSellWindowMs: numeric(env.GATE_EARLY_SELL_DEV_SELL_WINDOW_MS, 8000),
        netSolBlockBelow: numeric(env.GATE_EARLY_SELL_NET_SOL_BLOCK_BELOW, -0.05),
        maxHolderSharePct: numeric(env.GATE_EARLY_SELL_MAX_HOLDER_SHARE_PCT, 80),
        devSellAbsorbWindowMs: numeric(env.GATE_EARLY_SELL_DEV_SELL_ABSORB_WINDOW_MS, 6000),
        devSellMinDistinctBuyers: numeric(env.GATE_EARLY_SELL_DEV_SELL_MIN_DISTINCT_BUYERS, 3),
        devSellMinAbsorbPct: numeric(env.GATE_EARLY_SELL_DEV_SELL_MIN_ABSORB_PCT, 0.25),
      },
      observingTimeoutMs: numeric(env.DECISION_OBSERVING_TIMEOUT_MS, 35000),
      minGateWindowMs: numeric(env.GATE_MIN_WINDOW_MS, 1000),
    },
    runner: {
      highWindowMs: numeric(env.RUNNER_HIGH_WINDOW_MS, 12000),
      safeDrawdownPct: numeric(env.RUNNER_SAFE_DRAWDOWN_PCT, 0.25),
      rejectDrawdownPct: numeric(env.RUNNER_REJECT_DRAWDOWN_PCT, 0.4),
      recoverPct: numeric(env.RUNNER_RECOVER_PCT, 0.88),
      recoverWindowMs: numeric(env.RUNNER_RECOVER_WINDOW_MS, 12000),
      higherLowDeltaPct: numeric(env.RUNNER_HIGHER_LOW_DELTA_PCT, 0.02),
      requiredPositiveStreak: numeric(env.RUNNER_REQUIRED_POSITIVE_STREAK, 2),
      netSolPositiveThreshold: numeric(env.RUNNER_NETSOL_POS_THRESHOLD, 0),
      spikeNetSolThreshold: numeric(env.RUNNER_SPIKE_NETSOL_THRESHOLD, 0.03),
      spikeCooldownMs: numeric(env.RUNNER_SPIKE_COOLDOWN_MS, 7000),
      floorTolerancePct: numeric(env.RUNNER_FLOOR_TOLERANCE_PCT, 0.05),
      floorLiftPct: numeric(env.RUNNER_FLOOR_LIFT_PCT, 0.05),
    },

    devSell: {
      minBuyers: numeric(env.DEVSELL_MIN_BUYERS, 3),
      minTokenSharePct: numeric(env.DEVSELL_MIN_TOKEN_SHARE_PCT, 15),
      velocityBuyRatePerSec: numeric(env.DEVSELL_VELOCITY_BUY_RATE_PER_SEC, 1.2),
      velocityUniqueRatePerSec: numeric(env.DEVSELL_VELOCITY_UNIQUE_RATE_PER_SEC, 0.6),
    },

    // Growth-driven entry: se holdersProxy + marketCap "si moltiplicano", entra anche se i micro-gate sono borderline.
    growthEntry: {
      enabled: String(env.GROWTH_ENTRY_ENABLED ?? "true") === "true",

      baselineDelayMs: numeric(env.GROWTH_ENTRY_BASELINE_DELAY_MS, 500),

      minWindowMs: numeric(env.GROWTH_ENTRY_MIN_WINDOW_MS, 2500),
      maxWindowMs: numeric(env.GROWTH_ENTRY_MAX_WINDOW_MS, 22000),

      minHoldersMult: numeric(env.GROWTH_ENTRY_MIN_HOLDERS_MULT, 2.0),
      minMcapMult: numeric(env.GROWTH_ENTRY_MIN_MCAP_MULT, 1.6),

      minHoldersDelta: numeric(env.GROWTH_ENTRY_MIN_HOLDERS_DELTA, 10),
      minMcapDeltaSol: numeric(env.GROWTH_ENTRY_MIN_MCAP_DELTA_SOL, 12),

      requiredPasses: numeric(env.GROWTH_ENTRY_REQUIRED_PASSES, 2),

      maxTopHolderSharePct: numeric(env.GROWTH_ENTRY_MAX_TOP_HOLDER_SHARE_PCT, 45),
      blockIfDevSold: String(env.GROWTH_ENTRY_BLOCK_IF_DEV_SOLD ?? "true") === "true",
    },
  entry: {
    // conferma on-chain può richiedere >20s (RPC congestionati)
    pendingTimeoutMs: numeric(env.ENTRY_PENDING_TIMEOUT_MS, 90_000),
    cooldownAfterExitMs: numeric(env.ENTRY_COOLDOWN_AFTER_EXIT_MS, 600_000),
  },
    exit: {
      // Più aggressivi: Pump.fun 2026 fa pump più lunghi
      takeProfitPct: numeric(env.TAKE_PROFIT_PCT, 0.30),           // 50% base
      stopLossPct: numeric(env.STOP_LOSS_PCT, 0.20),              // -30% (dà respiro)
      trailingActivationPct: numeric(env.TRAILING_ACTIVATION_PCT, 0.30),
      trailingStopPct: numeric(env.TRAILING_STOP_PCT, 0.15),      // traila al 15% dal peak
      maxHoldSeconds: numeric(env.MAX_HOLD_SECONDS, 240),         // 4 minuti (molti x5+ dopo 2-3 min)
      momentum: {
        netSolPerSecThreshold: numeric(env.EXIT_MOMENTUM_NET_SOL_RATE_PER_SEC_THRESHOLD, 0.25),
        netSolPerSecScale: numeric(env.EXIT_MOMENTUM_NET_SOL_RATE_PER_SEC_SCALE, 0.3),
        maxBoostPct: numeric(env.EXIT_MOMENTUM_MAX_BOOST_PCT, 0.5),
      },
      microFall: {
        minEvents: numeric(env.EXIT_MICROFALL_MIN_EVENTS, 3),
        maxExposureMs: numeric(env.EXIT_MICROFALL_MAX_EXPOSURE_MS, 22_000),
        maxClusterGapMs: numeric(env.EXIT_MICROFALL_MAX_CLUSTER_GAP_MS, 5_000),
        tolerancePct: numeric(env.EXIT_MICROFALL_TOLERANCE_PCT, 0.05),
      },
      allowReentryAfterExit: String(env.DECISION_ALLOW_REENTRY_AFTER_EXIT ?? "false").toLowerCase() === "true",
    },
    maxConcurrentPositions: numeric(env.MAX_CONCURRENT_POSITIONS, 1),
    entryCooldownMs: numeric(env.ENTRY_COOLDOWN_MS, 1500),
  },
  growth: {
    totalSupply: numeric(env.defaultTotalSupply, 1_000_000_000),
  },
  trading: {
    entrySol: numeric(env.TRADING_ENTRY_SOL, 0.01),
    exitPercent: env.TRADING_EXIT_PERCENT || "100%",
  },
  wallet: {
    keypairPath: env.SOLANA_KEYPAIR_PATH || "./secrets/phantom-keypair.json",
  },
  tradingEndpoint: {
    slippagePct: numeric(env.TRADING_SLIPPAGE_PCT || 15, 15),           // 15% per alta vola
    priorityFee: numeric(env.TRADING_PRIORITY_FEE || 0.00015, 0.00015), // più visibile
    poolList: tradingPoolList,
    pool: tradingPoolList[0] || defaultPoolList[0],
    denominatedInSol: booleanString(env.TRADING_DENOMINATED_IN_SOL, "true"),
    skipPreflight: booleanString(env.TRADING_SKIP_PREFLIGHT, "false"),
    jitoOnly: booleanString(env.TRADING_JITO_ONLY, "false"),
  },
    signal: {
      solPriceUsd: numeric(env.SIGNAL_SOL_PRICE_USD, 137),
      marketCapDiscardUsd: numeric(env.SIGNAL_MARKET_CAP_DISCARD_USD, 25_000),
      marketCapEntryMinUsd: numeric(env.SIGNAL_MARKET_CAP_ENTRY_MIN_USD, 2_740),
      marketCapEntryMaxUsd: numeric(env.SIGNAL_MARKET_CAP_ENTRY_MAX_USD, 18_000),
      maxCreateMarketCapSol: numeric(env.SIGNAL_MAX_CREATE_MARKET_CAP_SOL, 100),
      solPriceUpdateIntervalMs: numeric(env.SIGNAL_SOL_PRICE_UPDATE_INTERVAL_MS, 30_000),
      idleThresholdMs: numeric(env.SIGNAL_IDLE_THRESHOLD_MS, 8000),
      minMarketCapSol: numeric(env.SIGNAL_MIN_MARKET_CAP_SOL, 45),
    maxMarketCapSol: numeric(env.SIGNAL_MAX_MARKET_CAP_SOL, 95),
    inactivityThresholdMs: numeric(env.SIGNAL_INACTIVITY_THRESHOLD_MS, 5000),
    microFallDrawdownPct: numeric(env.SIGNAL_MICROFALL_DRAWDOWN_PCT, 12),
    microFallRecoveryPct: numeric(env.SIGNAL_MICROFALL_RECOVERY_PCT, 6),
    microFallPendingTimeoutMs: numeric(env.SIGNAL_MICROFALL_PENDING_TIMEOUT_MS, 40_000),
  },
  tracking: {
    maxActiveMints: numeric(env.TRACKING_MAX_ACTIVE_MINTS, 80),           // più token
    subscribeBatchSize: numeric(env.TRACKING_SUBSCRIBE_BATCH_SIZE, 15),
    subscribeTickMs: numeric(env.TRACKING_SUBSCRIBE_TICK_MS, 200),
    inactiveUnsubscribeMs: numeric(env.TRACKING_INACTIVE_UNSUBSCRIBE_MS, 10_000),
    maxSubscribePerSecond: numeric(env.TRACKING_MAX_SUBSCRIBE_PER_SECOND, 30),
  },
};

export default config;
