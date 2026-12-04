# Vembit-first Treasury Paper (staged)
Vembit is the preferred market-data provider for the proposed deployment. Set TREASURY_NATIVE_MARKET_PROVIDER=vembit explicitly; OANDA remains an optional fallback for new sessions. An existing session retains its source and cost profile.

## Shared market plane
- One public SSE connection subscribes to XAUUSD, XAGUSD, EURUSD, GBPUSD, NAS100, SPX500 and US30.
- The collector writes raw marks, never fake bid/ask. Historical REST candles are paged and archived separately; the refresh schedule uses each timeframe's UTC bucket. Gaps remain visible.
- Dashboard reads XAUUSD mark and candles from authenticated shared endpoints, not an individual MT5 connection. Current price freshness and the mark basis are displayed. No trading credential is passed to the frontend.
- The same paper Arena handles existing XAUUSD strategies. A fixed per-run modeled spread, plus existing Arena slippage and commissions, is explicit in the session summary. This is a research approximation, not Vembit's actual spread or a guarantee of executable prices. The multi-symbol execution engine and Wajdi's complete model still need implementation.

## Staging and deployment gates
1. Confirm Vembit shared data-use rights and history read scope. No order permissions needed for this worker.
2. Review native-demo-schema.sql and vembit-market-schema.sql in a disposable database. Provision a separate least-privilege ingestion role with scoped INSERT/RLS; the app has read-only market-table access and existing owner-scoped Arena RLS.
3. Set server-only TREASURY_NATIVE_DEMO_ENABLED=1, TREASURY_MARKET_DATA_APPROVED=1, TREASURY_NATIVE_MARKET_PROVIDER=vembit, TREASURY_VEMBIT_READ_TOKEN and the existing DB/CA settings. TREASURY_VEMBIT_PAPER_SPREAD_USD must be configured explicitly using independently verified costs; no default. No secret committed.
4. Run node gold/lab/vembit-market-worker.mjs for one bounded cycle in staging. Validate provider timestamps, complete history, database writes, and error cases, then deploy the collector/worker on a dedicated always-on Treasury host using --loop. Monitor age, gaps, errors, database growth and provider quotas. Do not silently switch active sessions to a different source.
5. Verify the dashboard and Start/Stop with two separate authenticated mobile accounts; then run archived-data replay and complete strategy-specific tests. Persistent wallet ledger across runs is pending.
6. Live remains disabled; do not share a real-money account or trading token with other subjects.

No schema applied or production deploy in this increment. Mocked SQL tests do not establish database RLS correctness. The earlier real stream probe was read-only.
