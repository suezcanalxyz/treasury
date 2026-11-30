# GoldFlow: Oussema V2 repair and V3 research family

## Scope and provenance
Source repository: https://github.com/oussema-soltane/goldflow/tree/61642b02b97452451ec5464ce1ca81f296c7637f
Primary research candidate: SMC_CONFLUENCE_V2, 2026-11-17 preregistration. The original source is read-only to this integration account; this is a Treasury-side implementation, not a modification of GoldFlow. No source code copied verbatim. Oussema retains authorship of the strategy concept. No user IDs or account credentials are stored in this repository. Frozen V2 is never overwritten by challenger results.

## Section 6: implementation repairs
- Wilder ADX(14) with strict >22 and warm-up rejection, Wilder ATR(14).
- Causal input contract: confirmed structure/OB events available by signal close and H4/D1 trends available by entry; no forming candle; next contiguous M15 open only.
- 07:00 inclusive / 17:00 exclusive UTC weekdays. Verified news-calendar coverage required; +/-30 minutes inclusive.
- Structural stop: min(OB low, swing low) - 1.5 ATR for long; symmetric short; 2R target measured from actual executable fill.
- Frozen initial R, ordered bid/ask tick replay; stop before target before new BE activation. No optimistic OHLC sequencing. Stops can gap and costs can exceed expected risk.
- Size from 0.5% equity capped by remaining 2% daily risk budget, verified lot contract, floor rounding, single position; real MTM includes estimated liquidation costs. Caller must supply daily state and halt flag, not merely realized PnL if open positions exist.
- Promotion gate checker is not a statistical evaluator; it cannot enable demo/live execution.

## Section 4: independent challengers (preregister BEFORE looking at results)
All remain research-only. Each uses the identical V2 control except the named treatment. No combined V3.5 until component validation.
| ID | Treatment | First experiment |
|---|---|---|
| V3.1 | M5 entry confirmation | after M15 confirmation, wait at most 30 min for completed M5 OB touch and directional close beyond zone; enter first following quote. M1 and limit entries deferred as separate tests. |
| V3.2 | Premium/discount and FVG | known active same-direction FVG overlapping OB; entry within overlap and correct side of prior confirmed dealing-range midpoint. |
| V3.3 | Market regime | ADX >22 and rising relative to prior completed M15 value; test percentile/ATR compression separately later. |
| V3.4 | Exit management | 50% at 2R, 50% at 3R; reject impossible lot splits. Test structural trailing and alternative BE thresholds as separate preregistered treatments. |

## Outstanding integration (not delivered in this branch)
1. Implement or independently reproduce GoldFlow's causal SMC structural event detector, confirmed swings (W=2 M15, W=3 H4/D1), sweep and OB lifecycle; formal V2 spec vs V1 sweep/CHoCH detector ambiguity needs reconciliation. Verify event and timestamp provenance rather than trusting caller booleans. Real M15 close/open and first tick mapping must be tested including gaps.
2. Connect verified broker tick or bid/ask history, instrument metadata, news coverage, and daily ledger. Fallback spread $0.20 and adverse slippage $0.05 are research assumptions, not a verified broker execution model. Cost stress requires a parameterized replay adapter.
3. Build the chronological replay orchestrator and V3 treatment integration. Existing V3 helpers are isolated; they do not yet execute trades or override V2 gates. Partial exits need ordered tick replay, sizing and accounting, not just target planning.
4. Implement actual walk-forward folds, block bootstrap L=5, t-test, independent data manifest and config hash comparisons, interval overlap detection, and double-cost reruns. The current gate function consumes metrics; it does not calculate or authenticate them. Never use consumed historical data for prospective claims.
5. Check full source audit, parity against GoldFlow and Treasury tests before merge. No demo/live activation; no performance results are claimed.

## Acceptance
Compare all variants on the same registered independent windows and report N, PF, expectancy in R, net P&L, realized and MTM drawdown, rejection funnel, trade frequency, cost sensitivity and uncertainty. Require >=100 completed OOS trades, >=70% positive folds, PF>=1.30, lower 95% PF CI >1, p<0.05, drawdown <=10%, and positive net at 2x costs. Retain every failed experiment. Promotion means review only.
