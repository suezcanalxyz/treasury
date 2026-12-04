# Treasury multi-provider research architecture (2026-12-04)

## Decision
Treasury owns strategy specifications, revisions, reviews, job orchestration and comparison. QuantConnect Cloud is an optional managed research/backtest/paper engine, and standalone Apache-2.0 LEAN is an independent execution option with separately licensed data. Vembit remains an independent market-mark source and optional execution provider. No live trading enabled.

## Provider roles
- QuantConnect: Python/C# algorithms, CFD QuoteBars and ticks (OANDA), consolidators, execution and risk simulation, backtest API and cloud paper. Free cloud plan for manual minute/hour/day backtests; paid organization required for API, official CLI, ticks/seconds and live paper node. One pilot strategy first; no shared personal credentials or bypass of seat terms.
- Vembit: previously verified real-time mark stream and M1–Daily history; market data rights must be confirmed. Existing public API lacks bot creation and native backtest creation. Preserve current adapter, no automatic live order path.
- LEAN standalone: Apache-2.0 code with own licensed data, not a way to export QuantConnect platform data. Hosting capacity and dataset coverage require separate verification.

## Cloud data boundaries
QuantConnect terms https://www.quantconnect.com/terms and security/data use https://www.quantconnect.com/docs/v2/cloud-platform/security-and-ip permit ordinary results of own strategies, source code and normal trading signals. Do not copy raw market data or reconstructable outputs; use a separately licensed chart feed. For multiuser integration, confirm the applicable organization/seat and application terms with QuantConnect before production.

## Initial code
gold/lab/quantconnect-research.mjs implements official timestamped auth, project creation, main.py update, compile, backtest creation after successful compilation, and status polling. Approved operator only, allowed project IDs, no live or raw export methods, no automatic retries on ambiguous create failures. Three fixture tests passed on Windows. The client deliberately returns only job metadata for now. Not connected to a real account or database.

## Wajdi migration pilot
1. Define exact causal detection for HTF bias, liquidity sweep, POI, FVG, CHoCH, CISD, BB, AMD, optional SMT; document unresolved discretionary thresholds. No invented parameters labeled as confirmed.
2. Use QuoteBars with explicit timezone and M1->M5/M15/H1/H4/D1 consolidation; use bid/ask and confirmed structural events.
3. Build pending limit order lifecycle, initial stop at original sweep, structural target, cancel if target already reached, break-even/partial exits, session and risk limits. Separate macro calendar with point-in-time news and appropriate coverage; fail closed if required.
4. Test fixture cases then a limited historical pilot; validate against manual examples; expand training/validation/out-of-sample, compare Vembit and independently licensed feeds without exporting QuantConnect data.
5. Persist owner-scoped project and job metadata and permitted performance summaries, with strategy revision/hash, data source, resolution, fill model, period, fees, sample count and assumptions. No production deploy until authenticated smoke test, access/privacy and license review.

## Official documentation
- https://www.quantconnect.com/pricing/
- https://www.quantconnect.com/docs/v2/cloud-platform/api-reference/
- https://www.quantconnect.com/docs/v2/cloud-platform/live-trading/brokerages/quantconnect-paper-trading
- https://www.quantconnect.com/docs/v2/writing-algorithms/datasets/quantconnect/cfd-data
- https://www.quantconnect.com/docs/v2/ai-assistance/mcp-server
- https://github.com/QuantConnect/Lean
