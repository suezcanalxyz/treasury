# Treasury Paper — native demo pilot
Status: staged implementation on research/wajdi-execution-v1, not production-enabled.

## User flow
Authenticate only with Suez Identity, select an eligible strategy and virtual capital, Start. When native mode is enabled, the Strategy panel defaults to Treasury Paper. No personal MetaTrader connection or provider credential is needed. The market feed is shared, but Arena sessions, virtual balances, positions and trade results remain owner-scoped. The current model allocates independent virtual capital per strategy per run; a persistent unified cash ledger across runs is not yet implemented.

## Provider
OANDA Practice is an initial candidate for XAUUSD bid/ask and closed UTC candles. The read-only adapter uses GET on the practice host and has no order method. Verify account region/instrument availability, data entitlements and permission for server-side shared multi-user display/simulation before enabling. Do not assume a personal practice account grants redistribution rights. A licensed alternative provider can implement the same contract. Do not use Gold API indicative mid-prices as executable bid/ask. Vembit is not used by this demo.

## Staging setup
1. Review and test gold/lab/native-demo-schema.sql against a disposable database; it is a schema proposal, not an applied migration. Verify owner RLS and the unchanged legacy sessions, and provision a dedicated ingestion login with only INSERT access and corresponding RLS policies on the two shared market tables. The server application role has read-only access to shared prices.
2. Configure server-only environment variables: TREASURY_NATIVE_DEMO_ENABLED=1 and TREASURY_MARKET_DATA_APPROVED=1 only after approval. Worker requires TREASURY_OANDA_PRACTICE_ACCOUNT, TREASURY_OANDA_PRACTICE_TOKEN, TREASURY_MARKET_INGEST_DATABASE_URL and the existing TREASURY_DATABASE_URL / CA settings. No credentials in the frontend.
3. On a dedicated always-on Treasury worker host (not SeaCommons), run node gold/lab/native-demo-worker.mjs for one cycle. Verify actual quote timestamps, bid/ask, candle completeness, provider rights, and quote ingestion before running with --loop. The worker polls once per five seconds after each cycle, refreshes candles every minute, and advances separate owner-scoped sessions using the common Arena engine. No browser dependency.
4. Verify with two separate accounts in staging: Start without MT5, fresh and stale feed states, one active session per owner, independent capital and trade history, stop, and restart. Complete the shared dashboard/chart and wallet presentation before production. Run historical replay and complete strategy-specific tests before promoting a new strategy to demo.

## Limitations
Initial integration is XAUUSD only; other instruments, provider-specific market calendars, silver/news evidence, multi-symbol position management, permanent wallet ledger, historical performance and mobile production end-to-end testing remain pending. Do not represent simulated fills as actual broker transactions. Missing required data blocks the affected strategy; unavailable live quotes prevent new native starts. Live remains separate and disabled.
