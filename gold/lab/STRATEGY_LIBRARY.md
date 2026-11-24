# Treasury Strategy Library v1 — research specification

Status: **research only; no production routing, Auto approval or broker orders.**
Date: 2026-11-24. Code: strategy-library.mjs. All parameters are predeclared hypotheses, not estimates of optimal settings. The existing GOLD-001–005 demo remains a control group. The prior exploratory M5 screen is a different implementation; its results must not be attributed to these new versions.

## Common contract
- Input: timestamped executable bid/ask quote and **closed** OHLC bars on the strategy timeframe. Minimum 60 bars, recent 21 consecutive and recent last close. Higher timeframe: 60 H1 bars for M15 strategies, 60 H4 for H1 strategies. Broker bid and mid bar histories are different data products; report which is used and never silently mix sources.
- Session desk windows use IANA time zones and local wall clock: Tokyo 09–16, Shanghai 09–15, Dubai 09–15, London 08–16:30, New York 08–13, US Late 13–16. These are analytical windows, not claims about exchange opening times. Global still requires a verified broker calendar, rollover/holiday exclusion, fresh quote, macro calendar and portfolio authorization. Overlaps are deliberate; aggregate exposure must be checked.
- Feature definitions: EMA20/50, arithmetic ATR14, baseline mean TR from preceding 36 observations, RSI14 simple average, 20 prior closes mean/std; trend if EMA separation > 0.5 ATR and slope agrees; range if separation <=0.5 ATR and abs EMA20 slope <=0.12 ATR; shock if ATR >2.5 baseline. Mixed regimes abstain for directional/reversion signals. No future observations.
- Cost estimate per oz = ask-bid + 2*(slippage per side + commission per side); entry gate cost <= 20% of gross target, 15% for micro-scalps. Default risk 0.15% equity, scalps/events 0.10%, swing 0.20%. Initial stop is max($0.50/oz, stopATR*ATR); target = stop*targetR. Size down to broker minimum/step, margin and remaining aggregate risk; do not round up. Exits at observable executable side plus modeled slippage, gap fills at observed price, not requested stop. Time stop; swing trailing only ratchets after +1R. P&L must deduct both commissions; exit function returns quote fill, not ledger P&L.
- Market and calendar evidence must be fresh, timestamped, verified by upstream trusted code; calendar coverage must extend over maximum hold. Unknown market/calendar means no entry. EV uses event-specific evidence, not news headlines. RiskState.allowed is a required upstream assertion, not a portfolio manager. No network access or order routing in this module.

## Family and variant contracts
### TR — trend following
TR-01 global M5 pullback, TR-02 Tokyo M5 pullback, TR-03 NY late M5 pullback. All 0.8R target, 1.25 ATR stop, 30m maximum. Trend established by EMA rules; long when closed candle touches prior EMA20 from above/below, closes above it and bullish; mirror short. TR-04 M15 plus H1 trend confirmation, 2R, 120m. Invalid if trend not present or slope disagrees. Quick variants seek smaller moves, not guaranteed higher win rates.

### MR — mean reversion
MR-01 US and MR-02 Asia M5 Bollinger re-entry: require range regime, previous 20 close mean ±2 standard deviations, wick beyond band and close back inside toward mean. 0.8R, 30m. MR-03 global M5 RSI crossing back above 25/below 75 in range, 1R, 30m. MR-04 US M5 uses verified fresh exchange-traded-volume futures VWAP and verified futures-minus-spot basis; wick through anchor ±1.5 ATR and close back toward anchor. 1R. No synthetic VWAP from quote counts. MR fails in sustained trends; no averaging down.

### BO — opening range and volatility expansion
BO-01 Tokyo 15-minute range, BO-02 Shanghai 30, BO-03 London 30, BO-04 New York 30, BO-05 Dubai 30. M5, opening range made of exact consecutive bars from desk-local start. First closed crossing beyond range +/-0.1 ATR in next 90m; no entry before range complete. 1.8R / 60m. BO-06 global M5 compression: prior 12-bar range <4 ATR, then close > high+0.1 ATR or < low-0.1 ATR. 1.8R/60m. Cost and shock gates apply. Opening range anchors are analytic, not official venue opens.

### FB — failed breakout
FB-01 global M5, FB-02 Tokyo low rejection only, FB-03 US high rejection only. Range regime, wick through 12-bar prior extreme, close back by 0.1 ATR. 0.8R global/1R directional variants, 30m. No inferred stop hunting, no claims about hidden order flow; this is an observable pattern.

### EV — macro reaction
EV-01 CPI/PCE, EV-02 NFP: US M5, verified event release with as-of timestamps, surprise, pre-price and initial move >=ATR; after 5–45m, continuation only if close stays on same side of pre-price and directional candle confirms. EV-03 FOMC NY late reversal when close crosses pre-event reference opposite initial move. 0.10% risk, 1.5R, 45m. Requires actual release, expectations known before release, point-in-time values, official schedule and aligned quotes. No assumptions about reaction sign based on surprise alone. Event windows, embargo and event de-duplication belong to upstream scheduler. Until feed integrated: blocked.

### SC — micro scalping
SC-01 global M1 pullback, SC-02 global M1 Bollinger re-entry, SC-03 US late M1 failed breakout. 1 ATR stop, 0.8/0.8/1R targets, 8m time stop, 0.10% risk, cost <=15% target. Requires full timestamped bid/ask and measured latency/slippage; sampled quotes can miss stop/target crossings. Not HFT. Reject if cost/target or broker minimum lot fails; frequent small winners are not automatically profitable.

### SW — intraday swing
SW-01 M15+H1 pullback alignment, SW-02 H1 Donchian 20-bar breakout with trend, SW-03 H1+H4 pullback alignment. 2 ATR stop, 3R target, 240/720/720m max holds, risk 0.20%. After +1R, ratchet stop by 2 ATR measured on closed bars. Upstream market calendar must reserve enough time before rollover/closure; otherwise no entry. Never loosen stop. Long holding costs and financing must be modeled separately if permitted to cross a broker financing boundary.

### IM — intermarket
IM-01 M15 USD/yield confirmation, IM-02 M15 gold/silver confirmation, IM-03 US M5 COMEX confirmation. Directional regime must agree with aligned timestamped primary return and precomputed confirmation. 2R/120m, 2R/120m, 1.5R/60m respectively. Upstream adapters must estimate/validate sign and correlation on trailing samples; dollar/yield relationship can change, futures continuous series must be roll-adjusted, gold/silver is not a pairs trade without second-leg execution. No delayed daily series used as intraday tick data. Until verified adapters available: blocked.

## Portfolio design (not yet implemented)
- One position per strategy; shared risk book in dollars at stop, cap 0.50% of combined paper allocation per direction and 0.75% total, max three correlated simultaneous legs, daily portfolio loss 1%, peak-to-trough drawdown 3%; gaps can exceed limits.
- No martingale/grid/averaging down, no live promotion, no replacing occupied positions. Reserve cash if no qualified strategy. Compare cash, current GOLD control and simple fixed baseline. Global/desk overlap counted once in risk. Actual contract size, lot step, margin, financing and quote cadence belong to each connection.
- Lifecycle research -> developed -> historical test -> stress/walk-forward -> forward paper -> reviewed paper eligible. No fixture or prior screen constitutes approval. Minimum target 100 independent closed trades per variant with enough events/desk days, >=30 trading days of forward observation, PF>=1.2 net costs, positive expectancy, positive net stress (spread x1.5 and slippage x2), max DD<=3%, uncertainty estimates (block bootstrap by trading day), evaluate all preregistered variants and multiple testing. No claim that these thresholds ensure returns.
- For prospective test use untouched dates after 2026-11-24. Store run hashes, dataset IDs and period, bar source, market calendar version, contract assumptions, entry/exit reasons, rejects, turnover, time-in-market, P&L and risk, by desk and volatility regime. Walk-forward training/validation separated by time and purged at boundaries. Never optimize on forward sample.
- Prior exploratory screen (9,505,647 raw rows including warmup) 5–18 vs 19–22 Nov: short trend -14.743R/+5.183R, short range -3.608R/-0.305R; Asia trend +2.63R/+1.97R (32/7 trades), US range +3.65R/+0.79R (14/1 trades). Not independent out-of-sample, different gate/ATR definitions, no new variant is validated. External tick provenance attributed to Dukascopy by third-party archive; not broker verified.

## Evidence and source notes
- https://doi.org/10.1371/journal.pone.0174232 — intraday periodicity in precious metals; does not prove a strategy return.
- https://doi.org/10.1002/fut.21775 — varying London/New York price discovery; NY larger on average in sample.
- https://www.rieti.go.jp/en/publications/summary/17110007.html — Tokyo/New York differences in liquidity/information.
- https://www.sciencedirect.com/science/article/pii/S1042443121001876 — intraday technical rules in Shanghai gold futures fail persistent OOS performance after costs/data snooping.
- https://www.sciencedirect.com/science/article/pii/S1057521921002209 — news surprises and state-dependent gold price discovery.
- https://www.cmegroup.com/trading-hours.html — venue calendar reference, not broker CFD calendar.
- https://www.reuters.com/world/india/gold-edges-up-bargain-buying-after-selloff-us-inflation-data-awaited-2026-11-24/ — 24 Nov 2026 market context, not a predictive signal.
