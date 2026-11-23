# Treasury Gold

This Vercel application uses Suez Identity for private workspace access. The existing Node CLI in the repository root remains the Solana research engine. Vercel serves only the Gold workspace and its authentication handlers.

## Provisioning

1. In Suez Identity, register a confidential OAuth client named Treasury for Authorization Code with PKCE. Set the exact callback to `https://treasury.suezcanal.xyz/api/auth/callback`. Use `client_secret_basic` at the token endpoint.
2. Configure the Vercel production project with `TREASURY_OIDC_CLIENT_ID`, `TREASURY_OIDC_CLIENT_SECRET`, `TREASURY_SESSION_KEY` and `TREASURY_ADMIN_SUBJECT`. Generate the session key with `openssl rand -hex 32`. Set the subject to the Suez Identity user ID of the verified `republic@suezcanal.xyz` account. Keep all four values server-side.
3. Assign `treasury.suezcanal.xyz` to that project. Verify sign-in with the authorized account, rejection of a different Suez account, expiry and logout. Logout ends the Treasury session. It preserves the central Suez session for the other workspaces.

The initial permission check requires both the exact SSO subject and the verified admin email. Treasury keeps an encrypted host-only session and discards the provider tokens after callback validation. There is no MetaTrader credential entry or order execution in this increment.

## Strategy studio and local quotes
Run `node --test gold/test/paper.test.js` for a deterministic, credential-free demo of entry, exit, spread, slippage and drawdown. For a quick MT5-fed trial set a 1-minute timeframe and 2/3-period averages. The engine needs consecutive completed candles and a crossover before opening a simulated position.

The Treasury tables live in the `treasury` schema of the shared Suez Identity PostgreSQL database (not a separate database). Set `TREASURY_DATABASE_URL` server-side to the Supabase serverless-compatible pooler connection string. PostgreSQL TLS is strictly verified: set `TREASURY_DB_CA_PEM` to the complete root certificate PEM from Supabase Dashboard → Database → SSL Configuration (newlines or literal `\\n` are supported). Do not disable certificate validation or put secrets in frontend environment variables. The application qualifies all Treasury tables with the `treasury.` schema prefix. Run `node --test gold/test/database.test.js` for the TLS configuration tests. The studio stores settings, multilingual notes and uploaded source text as immutable strategy revisions. Source files are saved for review. There is no automatic execution of uploaded scripts.

The demo records the selected revision and virtual capital and persists after the browser closes. Incoming MT5 quotes drive a paper engine using candle-close moving-average crossovers, observed bid/ask, adverse configured slippage and a conservative unleveraged size cap, with one simulated position. Stop, target, drawdown and reversal use the next observed quote. Ending a session archives the last marked state, including any position still open. Written rules and uploaded scripts are research inputs. The macro pause parameter is stored for future calendar-based execution. The paper engine submits no MetaTrader orders.

On a dedicated Windows machine with MetaTrader 5 and Python, install the broker terminal and the `MetaTrader5` Python package. Set `TREASURY_GOLD_SYMBOL` if the broker uses a suffix and run `python gold/watch_mt5.py` under the Windows user that owns the terminal session. Set the same random `TREASURY_QUOTE_KEY` on the worker and deployment. The machine must stay awake and connected. Add automatic startup under the correct Windows identity and verify terminal access after a reboot. Treasury reports the latest tick and marks the worker offline when no updates are received.

The macro panel reads the Federal Reserve monetary-policy RSS feed. X/Twikit, FUTURES integration and broker execution are separate integration steps.


## Strategy Workspace · manual and auto paper portfolios

The Dashboard has two workspaces: Chart (real XAU/USD quotes with revision-linked, persisted chart annotations) and Strategy (a rule builder, revisions, research notes, screenshots and prompt proposals).

Manual demo permits **1–5 concurrent saved strategies**; each gets a separate virtual allocation and state. Auto demo permits selecting a strategy pool and a maximum of **1–5 concurrent** strategies. At each valid market tick a deterministic, transparent selector considers UTC entry window, observed spread, recent volatility and configured risk. It pauses ineligible flat legs and may rotate an inactive slot only after a 15-minute dwell; **open positions are never rotated**. Results are paper-only and a selection audit is saved. The heuristic does not claim predictive accuracy. Auto never invents market quotes or results, and will wait when the input feed is stale or has insufficient observations. A single portfolio session can be active at once.

The Rule Builder supports USD/oz or percentage stop loss and take profit, UTC entry windows, observe-only mode, and up to 20 named numeric research variables. The variables are preserved with immutable strategy revisions but do **not** change the execution engine until a matching executable rule is implemented.

Authenticated PNG/JPEG screenshots (up to 2 MiB each) are stored as private PostgreSQL bytea evidence linked to the exact strategy revision. The user may add a prompt and optionally consent to external image analysis. Without opt-in, only the written prompt is parsed for explicit numeric parameter proposals. With opt-in and a configured server-side `TREASURY_VISION_API_KEY`, the screenshot and prompt are sent to the OpenAI Responses API; `TREASURY_VISION_MODEL` optionally selects a supported vision model (default: `gpt-4.1-mini`). If the provider is unavailable, the evidence is still stored and marked as unprocessed. All visual findings are unverified research proposals; they are **never applied automatically**. Use “Copy to editor for review,” check values, then explicitly save a new strategy revision.

Keep image API keys server-side in Vercel Production environment variables; never place them in public assets. Do not enable production trading merely by connecting a wallet. Private images are served only to the authenticated Treasury admin from `/api/gold/research?image=<id>`.


## Bot Builder · production-oriented interface

The viewport is fixed on desktop and mobile. Navigation is one Chart/Strategy switch, with independently scrollable panels, one Demo control and no duplicate wallet/strategy menu. The Strategy workspace starts with a plain-language prompt. `POST /api/gold/compile` maps explicitly supported numeric instructions into the editable rule builder. Unrecognized indicators (e.g. RSI, MACD) are marked unsupported rather than silently executed. Drafts always require a deliberate Save revision action.

Every strategy revision stores `author_subject` (immutable verified Suez Identity principal) and `author_nickname` (human-friendly snapshot). The user can change their nickname; prior revisions retain their original attribution. Strategies and demos are retrieved only for the authenticated principal.

The **unified analysis record** distinguishes:
- `market_quote`: authenticated signed quote worker observations, deduplicated to one per strategy per UTC minute, never screenshots;
- `chart_annotation`: timestamped user observations against actual price data;
- `screenshot`: private PNG/JPEG evidence with prompt and explicit source provenance;
- `simulation`: synthetic or real replay outputs, with source clearly differentiated by `market_source`.

### MetaTrader 5 account gateway

MetaTrader does **not** use a crypto wallet signature for native account authentication. The first phase registers broker server, account number and account environment as a **read-only connection request**. No MT5 password, trading secret, wallet private key or broker token is collected by the browser. The user-visible status remains `awaiting_bridge` until a separately deployed and configured MT5 terminal/bridge, using `TREASURY_MT5_BRIDGE_SECRET` (at least 32 characters, server-side only), proves possession of a one-time challenge through a signed request to `/api/gold/mt5-bridge`.

Bridge proof fields: `connection_id`, `nonce`, `login`, `server`, `timestamp` (Unix milliseconds), `access: "read_only"`. The signature header `x-treasury-bridge-signature` is lowercase SHA-256 HMAC of the canonical string `connection_id:nonce:login:server:timestamp:READONLY`. Requests must arrive within 60 seconds of their signed timestamp and within 10 minutes of challenge issuance. Verification updates only the connection status; no trading order route is installed or activated. Add an actual MT5 bridge worker on a supported computer before claiming a connected account.

Native MetaTrader5 Python requires a local terminal and broker login/server authorization. Wallet authentication could be an additional identity factor, but does not replace broker credentials. Execution must eventually require separate user consent, risk checks, order limits, broker-reported positions, paper/live separation and a kill switch before enabling live trading.

### Reproducible production database fixture

`Strategia 1` is saved under Suez Identity account `debc9514-b60e-4677-b3e9-0bf7e6793df8` (nickname `republic`) as a functional smoke-test fixture. The stored run used **six SYNTHETIC** XAUUSD price observations, portfolio USD 25,000, one long position of 10 oz, with gross realized paper P&L +USD 57. The fixture has `market_source='synthetic_fixture'` and a `simulation` analysis event with `status='validated_fixture'`; synthetic observations were never inserted into real quote history. These results do not validate profitability on real market data. The external quote worker is still needed to test real replay and live feed ingestion.

The optional screenshot vision API requires explicit per-upload consent and `TREASURY_VISION_API_KEY`, separate from the broker bridge. It may propose research parameters, not submit real trading orders.


## Reliable MT5 feed v2 — broker prices, recovery and execution boundary

**Production topology:** an always-on dedicated Windows VPS running the *broker's actual MetaTrader 5 desktop terminal*, with a locally configured account and the official `MetaTrader5` Python module. The terminal is the source of broker bid/ask/contract data. Treasury on Vercel receives authenticated HTTPS observations and stores them in Suez Identity PostgreSQL. Browser refreshes come from `GET /api/gold/market` (every 5s while foregrounded), not by directly accessing the broker account.

**Vercel Production secrets:** `TREASURY_QUOTE_KEY` (random >=32 chars), `TREASURY_DATABASE_URL` (shared Suez Identity), `TREASURY_DB_CA_PEM` (verified Supabase CA). All must be **server-only**. Never put them in Vercel public environment variables.

**On the MT5 Windows host:**
1. Install MetaTrader 5, log into the broker **Demo** account manually, select the exact broker Gold symbol in Market Watch and verify bid and ask change. Install a compatible Python and `pip install MetaTrader5`.
2. In user-scoped secret environment configuration, set:
   - `TREASURY_QUOTE_KEY` to the **same** random key used server-side;
   - `TREASURY_GOLD_SYMBOL` to the broker's exact symbol (e.g. `XAUUSD` or `XAUUSDm`);
   - `TREASURY_MT5_ACCOUNT_LOGIN` and `TREASURY_MT5_BROKER_SERVER` to reject accidental account switching;
   - `TREASURY_MT5_ENVIRONMENT=demo` initially;
   - `TREASURY_SPOOL_PATH` to a persistent, access-restricted local SQLite path.
3. Run `python gold/mt5_feed_worker.py`. The bridge initializes MT5 once per connection, sends a recent tick about every 2 seconds when the broker updates, heartbeats every 15 seconds and retries with bounded backoff after loss of connectivity. It spools unsent ticks locally and backfills historical data via `/api/gold/backfill` after reconnect. Historical requests **cannot** run paper or broker trades. On reconnection it also asks MT5 for broker ticks covering up to the last 30 minutes, capped at 5000 per recovery. Gaps beyond available broker history must be labeled missing, not inferred.
4. Run under a dedicated non-admin Windows user with persistent interactive terminal session and Task Scheduler at login, with restart-on-failure; do not run as a Session 0 Windows service if MT5 GUI cannot be accessed. Prefer a Windows VPS physically near the broker and an independent machine/terminal monitoring alert.

**Read-only broker verification:** Register the account in the Treasury MT5 panel. If a bridge proof is required, configure `TREASURY_MT5_CONNECTION_ID`, `TREASURY_MT5_CHALLENGE_NONCE`, `TREASURY_MT5_BRIDGE_SECRET` on the Windows host and the same bridge secret on Vercel. The bridge can attest the account only after checking the actual terminal account number and broker server. No MT5 password is sent to Treasury. Verification does not grant order execution.

**Endpoints:**
- `POST /api/gold/quote`: authenticated fresh broker tick, rejects ticks >60s old or >5s in future, stores each timestamp only once and advances paper strategies *after* committing genuine market data.
- `POST /api/gold/backfill`: authenticated batches of up to 200 older tick observations, only stores history and candle aggregates. It never calls execution logic.
- `POST /api/gold/feed-health`: authenticated worker heartbeat, market and terminal status; `GET` requires Treasury Suez Identity.
- `GET /api/gold/market`: authenticated chart snapshot from last broker quote and indexed 1m OHLC candles, with quote and heartbeat freshness.
- `treasury.treasury_feed_backfill_audit`: broker history recovery audit. `treasury.treasury_gold_quote_history`: raw accepted quotes. `treasury.treasury_gold_candle_1m`: minute OHLC from accepted observations. These tables never contain generated sample prices.

**Order execution is NOT enabled.** A reliable live MT5 order route must be a distinct *broker-hosted* executor, not a Vercel HTTP request treated as an order. The next gated stage needs: explicit account and strategy authorization, broker-reported `symbol_info` contract size/tick size/volume min-step/max, live broker `account_info` margin/equity, `order_check` preflight, duplicate-proof order-intent ID, serialized dispatch per account, `order_send` only after passing all gates, broker retcode confirmation and positions/deals reconciliation, a kill switch and daily risk limits. Never retry a timed-out `order_send` without querying the broker for execution status first. A Solana/crypto wallet signature does not authorize an MT5 broker account.

**Limits:** the Python polling bridge is near-real-time, not exchange-grade tick-by-tick/HFT; it samples the latest tick roughly every 2s. For latency-critical execution, replace polling with a broker-terminal MQL5 Expert Advisor using `OnTick`, with the executor collocated on that same terminal. MT5 CFDs for XAUUSD are broker-specific, not a universal exchange feed. Broker Demo account first; live trading remains disabled pending a separate security review and explicit authorization.

### MetaQuotes-Demo epoch offset (opt-in, verified 2026-11-24)

One real MetaQuotes-Demo XAUUSD feed was observed returning epoch milliseconds **7200s ahead of Windows UTC**, consistently across 10 live observations; it is not safe to generalize that behavior to other MT5 brokers. On that specific feed only, with a manually verified system clock, set `TREASURY_MT5_BROKER_SERVER=MetaQuotes-Demo` and `TREASURY_MT5_TIMESTAMP_OFFSET_SECONDS=7200` on the Windows worker. The worker subtracts 7200 seconds before transmitting current ticks, spooling or importing broker recovery ticks, and reporting feed timestamps. It checks fresh raw timestamps against the configured offset on every poll; if the offset changes, the worker fails closed and refuses to transmit, rather than silently shifting prices. Leave the setting unset for brokers with correct UTC Unix timestamps. Keep raw evidence from the original MT5 terminal (it is not persisted in the Treasury normalized quote table), and do not treat broker-specific corrections as universal time zone rules. Restart the worker after changing the setting. Trading orders remain disabled.
