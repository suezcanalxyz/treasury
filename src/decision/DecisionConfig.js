export const DecisionConfig = {
  microWindowMs: 8000,
  watchWindowMs: 25000,
  rocketCheckWindowMs: 3000,
  minHolderTokens: 1,
  microThresholds: {
    events: 8,
    uniqueNonDev: 5,
    holdersProxy: 6,
    deltaMcap: 0.12,
    deltaCurve: 0.18,
  },
  watchThresholds: {
    events: 20,
    uniqueNonDev: 12,
    holdersProxy: 10,
    deltaMcap: 0.35,
    deltaCurve: 0.35,
  },
  growth: {
    slopeMcap: 0.25,
    slopeCurve: 0.25,
  },
};

export const ENTRY_REASONS = {
  micro: "micro_gate",
  watch: "watch_gate",
};

export const GROWTH_STATES = {
  GROWING: "GROWING",
  NOT_GROWING: "NOT_GROWING",
  HOLDING: "HOLDING",
};
