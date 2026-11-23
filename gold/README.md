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

Authenticated PNG/JPEG screenshots (up to 1 MiB each) are stored as private PostgreSQL bytea evidence linked to the exact strategy revision. The user may add a prompt and optionally consent to external image analysis. Without opt-in, only the written prompt is parsed for explicit numeric parameter proposals. With opt-in and a configured server-side `TREASURY_VISION_API_KEY`, the screenshot and prompt are sent to the OpenAI Responses API; `TREASURY_VISION_MODEL` optionally selects a supported vision model (default: `gpt-4.1-mini`). If the provider is unavailable, the evidence is still stored and marked as unprocessed. All visual findings are unverified research proposals; they are **never applied automatically**. Use “Copy to editor for review,” check values, then explicitly save a new strategy revision.

Keep image API keys server-side in Vercel Production environment variables; never place them in public assets. Do not enable production trading merely by connecting a wallet. Private images are served only to the authenticated Treasury admin from `/api/gold/research?image=<id>`.
