# XAU/USD strategy parameters — Adaptive and Intrabar

Public built-in research specification; not private reviewed revisions or running user snapshots. [Machine-readable JSON](parameters.json) is checked against runtime exports in CI. Paper hypotheses, no profitability claim.

| ID | Strategy | Frame min | Desk | Max leg risk | Stop ATR baseline → adaptive | Target R baseline → registry | Max hold min | Effective target |
|---|---|---|---|---:|---:|---:|---:|---|
| TR-01 | Global Quick Trend | 5 | GLOBAL | 0.15% | 1.25 → 1.5 | 0.8 → 1.5 | 30 | Adaptive formula |
| TR-02 | Asia Trend | 5 | ASIA | 0.15% | 1.25 → 1.25 | 0.8 → 1.5 | 30 | Adaptive formula |
| TR-03 | US Late Trend | 5 | US_LATE | 0.15% | 1.25 → 1.5 | 0.8 → 1.8 | 30 | Adaptive formula |
| TR-04 | Multi-timeframe continuation | 15 | GLOBAL | 0.15% | 1.25 → 1.5 | 2 → 2.5 | 120 | Adaptive formula |
| MR-01 | US Bollinger Re-entry | 5 | US | 0.15% | 1.25 → 1.25 | 0.8 → 1.2 | 30 | Adaptive formula |
| MR-02 | Asia Range Re-entry | 5 | ASIA | 0.15% | 1.25 → 1 | 0.8 → 1.2 | 30 | Adaptive formula |
| MR-03 | RSI exhaustion | 5 | GLOBAL | 0.15% | 1.25 → 1.25 | 1 → 1.5 | 30 | Adaptive formula |
| MR-04 | Futures VWAP reversion | 5 | US | 0.15% | 1.25 → 1.5 | 1 → 1.5 | 30 | Registry formula |
| BO-01 | Tokyo opening range | 5 | ASIA | 0.15% | 1.25 → 1.5 | 1.8 → 2 | 60 | Registry formula |
| BO-02 | Shanghai opening range | 5 | CHINA | 0.15% | 1.25 → 1.5 | 1.8 → 2 | 60 | Registry formula |
| BO-03 | London opening range | 5 | EUROPE | 0.15% | 1.25 → 1.75 | 1.8 → 2.5 | 60 | Registry formula |
| BO-04 | New York opening range | 5 | US | 0.15% | 1.25 → 1.75 | 1.8 → 2.5 | 60 | Registry formula |
| BO-05 | Dubai opening range | 5 | MIDDLE_EAST | 0.15% | 1.25 → 1.5 | 1.8 → 2 | 60 | Registry formula |
| BO-06 | Global compression breakout | 5 | GLOBAL | 0.15% | 1.25 → 1.75 | 1.8 → 2.5 | 60 | Adaptive formula |
| FB-01 | Global failed breakout | 5 | GLOBAL | 0.15% | 1.25 → 1.25 | 0.8 → 1.5 | 30 | Adaptive formula |
| FB-02 | Asia low rejection | 5 | ASIA | 0.15% | 1.25 → 1.25 | 1 → 1.5 | 30 | Adaptive formula |
| FB-03 | US high rejection | 5 | US | 0.15% | 1.25 → 1.5 | 1 → 1.8 | 30 | Adaptive formula |
| EV-01 | Post CPI / PCE continuation | 5 | US | 0.1% | 1.25 → 2 | 1.5 → 2.5 | 45 | Registry formula |
| EV-02 | Post NFP continuation | 5 | US | 0.1% | 1.25 → 2 | 1.5 → 2.5 | 45 | Registry formula |
| EV-03 | FOMC reaction reversal | 5 | US_LATE | 0.1% | 1.25 → 2.5 | 1.5 → 3 | 45 | Registry formula |
| SC-01 | Cost-adjusted micro pullback | 1 | GLOBAL | 0.1% | 1 → 1 | 0.8 → 1.2 | 8 | Adaptive formula |
| SC-02 | Micro range re-entry | 1 | GLOBAL | 0.1% | 1 → 1 | 0.8 → 1.2 | 8 | Adaptive formula |
| SC-03 | Micro failed breakout | 1 | US_LATE | 0.1% | 1 → 1.2 | 1 → 1.5 | 8 | Adaptive formula |
| SW-01 | ATR trend runner | 15 | GLOBAL | 0.2% | 2 → 2 | 3 → 3 | 240 | Adaptive formula |
| SW-02 | Donchian swing | 60 | GLOBAL | 0.2% | 2 → 2.5 | 3 → 3 | 720 | Registry formula |
| SW-03 | H4 momentum | 60 | GLOBAL | 0.2% | 2 → 2.5 | 3 → 3.5 | 720 | Adaptive formula |
| IM-01 | Dollar and yield confirmation | 15 | GLOBAL | 0.15% | 1.25 → 1.5 | 2 → 2 | 120 | Registry formula |
| IM-02 | Gold silver confirmation | 15 | GLOBAL | 0.15% | 1.25 → 1.5 | 2 → 2 | 120 | Registry formula |
| IM-03 | COMEX futures confirmation | 5 | US | 0.15% | 1.25 → 1.5 | 1.5 → 2 | 60 | Registry formula |

Adaptive overrides for pullback, mtf, Bollinger, RSI, failed breakout, compression: higher-frame context 1→5→15→60→240 minutes; structural stop max(0.50 USD/oz, 0.75× original ATR stop, structural distance + 0.12 ATR), reject above original stop. Directional target 1.65R; range target min(1.35R, distance to prior mean), minimum 1.10R. Estimated cost ≤22% of target; spread ≤0.35 ATR; displacement ≤0.45 ATR; ATR/base ≤2, candle range ≤2.2 ATR. Directional body ≥0.20 ATR, close location ≥0.60, six prior bars, breakout 0.03 ATR, pullback tolerance 0.15 ATR, RSI below 78/above 22. Range band 1.6 SD, sweep reclaim 0.08 ATR, RSI reentry 48/52. Compression range ≤4 ATR, breakout 0.08 ATR, body >0.25 ATR. ORB, Donchian and silver retain applicable registry rules. Initial risk scale 65%, after ≥20 closed observations by regime 40% or at most 100% original, pause after ≥40 and mean R < -0.15. Extra volatility scaling 65% above 1.5 ATR/base for adaptive entry. No opposing exposure; max 2 same-direction positions, aggregate estimated original-stop risk ≤0.3% equity; daily loss latch 1%, peak drawdown latch 3%. Gaps may exceed thresholds. Costs: modeled 0.10 USD/oz slippage and 0.05 commission per side plus observed spread. Adaptive exits: adverse full post-entry candle at loss ≥0.5R trend/0.4R other, prior net excursion <0.15R; no progress after 2 timeframes at loss ≥0.30R; meaningful favorable excursion ≥1R trend/0.75R other and subsequent retracement. Original protection BE 0.6R, lock 1R, locked 0.25R, trail 0.65R, buffer 0.05R. Exact ordering in [adaptive engine](../../gold/lab/adaptive-engine.mjs) and [evaluator](../../gold/lab/strategy-library.mjs).

Six strategies remain blocked without external macro/futures evidence. IM-02 requires actual aligned silver. Price-only historical replay cannot validate any of these seven. Baseline is built-in v1; reviewed database revisions are excluded. Existing session snapshots remain unchanged.

## Intrabar — separate experimental family

IB-01 momentum, IB-02 pullback, IB-03 range rejection. Evaluate actual sampled quotes every 5 seconds after 180 seconds of continuous history, 15/60/180-second returns, 1-second observation bins, max 12-second gap, 30-second post-exit cooldown, 0.10% original leg risk, max 5 entries/day, 5-minute hold, 1.6R target, costs <=20% target. Shared adaptive risk caps. No synthetic ticks or broker orders. The current server still processes quote batches every 30 seconds, so this is intrabar paper replay on observed samples, not real-time low-latency execution. See [engine](../../gold/lab/intrabar.mjs). No demonstrated edge. All selects all 32 current research strategies; historical 29-strategy controls remain frozen.
