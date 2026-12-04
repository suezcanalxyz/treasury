# Vembit market data — 2026-12-04
Read-only investigation, no trades, no wallet access, no live activation.

Official API reference: https://vembit.com/api-docs
Public SSE: GET https://vembit.com/api/market/stream?s=XAUUSD,XAGUSD
Authenticated read-only historical data: GET https://vembit.com/api/v1/candles?symbol=XAUUSD&interval=1m&limit=500
Use the end cursor to page back; documentation lists up to 1000 per REST request, connector exposes up to 500.

## Observed evidence
- Markets: XAUUSD, XAGUSD, EURUSD, GBPUSD, NAS100, SPX500 among others.
- Connector ticker observations at 2026-12-04T11:17:14.337Z had measured age 95ms in the requesting runtime.
- M1: two pages, 500 rows each, 2026-12-03T18:38Z to 2026-12-04T11:17Z, including latest possibly incomplete bar.
- M5, M15, H1, H4, D1: 500 rows each; earliest dates 2026-12-02, 2026-11-26, 2026-11-04, 2026-08-13, 2025-04-30 respectively. Gaps exist. Full retention not established.
- Windows test using new public SSE adapter: 15 accepted XAUUSD/XAGUSD updates in 7509ms, observed provider timestamps 1796383118223–1796383125092. No token supplied.
- 12 targeted tests passed (Vembit adapter, native demo, native demo store). Actual public stream verified separately. No production deployment.

## Integration boundary
Vembit payload supplies a single provider mark, NOT a verified executable bid/ask. Adapter never manufactures zero spread or feeds the mark into the bid/ask Arena. Use it for charts, signal research and a separate explicitly modeled-cost paper execution adapter, or combine with an independently licensed bid/ask feed without silently mixing price bases. Historical bars are labeled provider_mark; omit incomplete, future and unaligned candles, retain gaps. Report anomalies and reconcile against independent evidence.
Production requirements: verify data-use and redistribution rights; persistent server collector with reconnect, heartbeat, bounded buffering, source-specific archive and health checks; separate read-only history credential; chart integration and paper execution cost policy; live remains separate. No credentials in clients or committed source. Vembit public stream accessibility alone does not establish a redistribution license.
