# Treasury

**Open quantitative research for XAU/USD.** Paper-only Gold workspace with read-only MT5 connection, causal market-regime signals, adaptive risk controls and bid/ask tick replay. Optimized is experimental Adaptive v1; profitability is not established.

- [Public parameters — 29 Adaptive + 3 Intrabar research strategies](docs/strategies/README.md) · [JSON definitions](docs/strategies/parameters.json)
- [Adaptive implementation](docs/TREASURY_ADAPTIVE_PAPER.md) · [Demo startup](docs/TREASURY_UNIFIED_CONNECTOR.md) · [Validation](gold/lab/VALIDATION_PROTOCOL.md)

[Open Treasury](https://treasury.suezcanal.xyz/) · MIT. Gold is simulated only; no broker orders. The separate legacy Solana CLI below can route transactions; it is not the Gold demo.

## Legacy Solana research CLI

For the private Gold workspace and Suez SSO setup, see [Treasury Gold](gold/README.md). The engine described below is the Solana research CLI.
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![Solana](https://img.shields.io/badge/Solana-mainnet-14F195?logo=solana&logoColor=black)](https://solana.com)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Built to answer: can a stream of noisy on-chain events be turned into a disciplined, unit-testable trading decision — not a gut call? Treasury is a real-time WebSocket signal engine for Solana pump.fun token launches: it ingests live create/trade events, scores each mint through a multi-stage decision pipeline (micro gate → watchlist → entry gate → runner/exit), and can route trade execution through PumpPortal's Lightning Transaction API. Ships with structured JSON logging, a live HTTP dashboard, and a deterministic replay harness for testing gate logic against recorded event streams.

> Educational / research project demonstrating real-time stream processing, stateful decision-gate design, and exchange API integration. Not financial advice; trading memecoins carries high risk of total loss.

## Live token chart, engine markers overlaid
SB = signal buy, SS = signal sell — captured from the dashboard's linked chart view:

![dashboard example 1](docs/dashboard-1.png)
![dashboard example 2](docs/dashboard-2.png)

## Architecture
- **Ingestion** (`src/ws/PumpPortalClient.js`, `src/engine/SubscriptionManager.js`) — WebSocket client subscribing to per-mint create/trade streams with backpressure-aware batching (`TRACKING_*` limits).
- **State** (`src/engine/TokenStore.js`, `Ledger.js`, `Metrics.js`, `Growth.js`) — per-mint ledger aggregating trades into rolling windows (8s micro / 25s watchlist), holder-proxy and velocity metrics.
- **Decision** (`src/decision/DecisionEngine.js`, `DecisionConfig.js`) — pure, config-driven gate functions (micro → watchlist → entry → early-sell/runner) so thresholds can be tuned or unit-tested without touching I/O.
- **Trading** (`src/trading/PumpPortalTrader.js`, `PositionManager.js`, `RiskManager.js`, `Wallet.js`) — position sizing, take-profit/stop-loss/trailing exit policy, trade requests via PumpPortal Lightning API, confirmation via Helius (primary) / QuickNode (fallback).
- **Observability** (`src/http/server.js` + `dashboard.html`, `src/logger.js`, `src/loggers/*`) — JSON-line event log for every pipeline step, `/state` and `/state/:mint` HTTP endpoints, live dashboard polling every 3s.

## Overview
- WS PumpPortal handles `create` and `trade` feed (subscribeNewToken and subscribeTokenTrade) with payloads as documented by PumpPortal WebSocket (see official PumpPortal doc at https://pumpportal.io/docs/ws).
- Gate decisions now rely exclusively on WS trades plus ledger/metrics aggregation; the watchlist gate tracks holders proxy, velocity, net SOL flow, and early sell signals.
- All thresholds and windows are defined in `src/decision/DecisionConfig.js`, and `DecisionEngine` exposes pure gate functions used across the flow.
- The trading flow requests trades through PumpPortal's Lightning Transaction API, letting PumpPortal simulate/sign/dispatch the bundle while the engine only confirms the returned signature via Helius/QuickNode.

## Quickstart
1. Copy `.env.example` to `.env` inside this folder, fill in:
   * `PUMP_PORTAL_WS_URL`, `PUMP_PORTAL_TRADE_API_URL`, and `PUMP_PORTAL_API_KEY` (PumpPortal WS + Lightning trade API; the legacy `PUMP_PORTAL_TRADE_LOCAL_URL` is still available if needed).
   * `HELIUS_RPC_URL` and `QUICKNODE_RPC_URL` (both must start with `https://`; the trader uses them to confirm signatures and fees).
   * `SOLANA_KEYPAIR_PATH` pointing to your Phantom keypair file (the engine still loads the keypair to surface the public key metadata on each trade request).
2. Install dependencies: `npm install` (requires Node 20+).
3. Start the engine: `npm start`.
4. Optionally replay sample events: `npm run replay` (uses `data/sample_events.jsonl`).

## Configuration & thresholds
All thresholds live in `src/decision/DecisionConfig.js` and are parametrized through `src/config.js`. Adjust:
- Micro gate counters (`events8s`, `holdersProxy`, `deltaMcap`, `deltaCurve`).
- Exit policy (`TAKE_PROFIT_PCT`, `STOP_LOSS_PCT`, `MAX_HOLD_SECONDS`, `TRAILING_*`).
- Signal caps now work in USD: the default entry window is **$5k–$15k** (converted to SOL via the live SOL price) and creates above **$20k** are dropped; tune them with `SIGNAL_MARKET_CAP_ENTRY_MIN_USD`, `SIGNAL_MARKET_CAP_ENTRY_MAX_USD`, and `SIGNAL_MARKET_CAP_DISCARD_USD`, plus refresh the SOL rate with `SIGNAL_SOL_PRICE_UPDATE_INTERVAL_MS`.

## Observability & dashboard
- Logs emit JSON lines for every key step (pumpportal.create.raw, pumpportal.trade.raw, ledger.update, metrics.update, snapshot.delta, gate.check, token.state, growth.update, token.enter, token.exit, etc.), so you can trace each mint from the create payload through delta calculations, gate evaluations, and position status.
- The HTTP server exposes /state and /state/:mint reports for the same metrics, plus a small dashboard at http://localhost:3000/dashboard. The SPA refreshes every 3s and shows each token's last decision, 8s/25s counters, holders proxy, and whether it is observing, on the watchlist, or in position.

## Wallet & trading
Trades now flow through PumpPortal's Lightning Transaction API. The engine POSTs to `PUMP_PORTAL_TRADE_API_URL?api-key=...` with `action`, `mint`, `amount`, `denominatedInSol`, `slippage`, `priorityFee`, `pool`, `skipPreflight`, and `jitoOnly`, and PumpPortal simulates, signs, and routes the bundle using its Solana nodes, SWQoS providers, and Jito relays before returning the transaction signature. The local Phantom keypair at `SOLANA_KEYPAIR_PATH` is still loaded so we can supply the public key metadata on each request even though the signature is handled upstream. After receiving the signature, the engine only uses Helius (primary) and QuickNode (fallback) to confirm the transaction and log the fees, so keep those RPC endpoints configured. Tune the `TRADING_*` environment variables to adjust entry size, slippage, priority fees, preferred pools, and the preflight/Jito routing overrides.

## Replay
`data/sample_events.jsonl` contains example PumpPortal create/trade payloads. Run `npm run replay` to feed them through the engine for testing metrics, growth, and gate decisions.

## Notes
- Derived `curvePercentage` is calculated internally from `vTokensInBondingCurve` using the fixed 1,000,000,000 supply to respect observed PumpPortal payloads.
- All trading decisions rely entirely on WS-driven metrics and internal aggregation.
