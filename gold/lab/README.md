# GOLD-001 Intelligence Lab

Research only. No broker order route, no live approval. The existing SMA 3/8 paper session is unchanged. The web interface is linked from the Strategy workspace and reads/writes authenticated immutable records in treasury.gold_lab_record. Private records are owner-scoped; sharing a draft is opt-in.

## Archive

On the Windows session already running MT5, pull this branch and run (Python 3.11+, MetaTrader5 installed):

```powershell
python gold/lab/mt5_archive.py --start 2026-07-15T00:00:00Z --end 2026-11-24T00:00:00Z --output gold-ticks.ndjson.gz --manifest gold-manifest.json
```

Confirm the broker's actual historical UTC timestamps; if a known offset is required, split at offset changes and explicitly pass --offset-seconds and --confirm-offset. Never assume the current offset applies to past data. Broker credentials stay on the terminal. Archive files may be large; keep them out of Git, outside the web root, and in a private Treasury storage location.

Alternative independent feed (do not represent as broker execution prices):

```bash
python3 gold/lab/dukascopy_archive.py import --start 2026-07-15T00:00:00Z --end 2026-11-24T00:00:00Z --archive ./gold-archive --scale 1000 --workers 1
python3 gold/lab/dukascopy_archive.py export --manifest ./gold-archive/manifest-20260715T00-20261124T00.json --output gold-ticks.ndjson.gz
```

Dukascopy uses hourly raw BI5 data, manifests and SHA256. HTTP failures are explicit; retry the range later after provider restrictions clear. Missing/empty hours are not fabricated. Verify provider scale against independently observed gold prices.

## Replay

```bash
node gold/lab/replay.mjs --ticks gold-ticks.ndjson.gz --manifest gold-manifest.json --from 2026-08-01T00:00:00Z --to 2026-11-24T00:00:00Z --capital 100 --out gold-report.json
```

Use the pre-test weeks for H4 warm-up. Compare original SMA baseline, GOLD-001 without macro filter, with verified macro filter, stressed slippage, broker-contract sizing (if reported) or explicitly hypothetical one-ounce minimum, and gold buy/hold/cash. Add --draft exported-draft.json to test the draft's supported parameters. Import report and manifest into the web Lab; imported records are unverified. No result automatically becomes an executable strategy.

Calendar optional: --calendar calendar.json. Calendar schema: coverageFrom, coverageTo (UTC ISO); verified (only after independent research review); events array with scheduledAt and knownAt (UTC epoch ms), impact (high/medium/low), source (official HTTPS URL), event name. Store actual, consensus, and release timestamps where independently available; never backfill revised values as if known before release. No verified calendar means the macro-enabled variant refuses entries. Live RSS snapshots are evidence, not a historical calendar. The current prompt compiler is deterministic, not an LLM: export drafts to Codex for development and reimport reports. No API billing.

## Gates

Run node --test gold/test/gold-lab.test.js. Treat August–November as development, not untouched out-of-sample. Before promotion, review missing hours, broker fees/financing, spread/slippage, timestamp offsets, sample size, per-regime returns and independent forward paper results. Fractional unleveraged simulation differs from broker lots; a minimum lot too large for risk budget must prevent entry. No live trading, no implied profitability.

## Verified third-party archive and promotion gates

The weekly importer pins a public publisher snapshot at commit 019f74d942545196adab8e481338fde7c4df67c4. Run on a research host with disk headroom:

```sh
python3 gold/lab/import_weekly.py
node gold/lab/weekly-replay.mjs --manifest "$HOME/treasury-gold-research/archive-manifest.json" --from 2026-08-01T00:00:00Z --to 2026-11-23T00:00:00Z --capital 100 --out "$HOME/treasury-gold-research/replay-aug-nov.json"
```

The pinned archive covers July 9 through November 22 inclusive; November 23 onward must be imported separately, never fabricated. File counts and timestamps are checked against publisher metadata and SHA256 recorded; full session coverage and original broker provenance are distinct gates. The replay streams original bid/ask records, with the original SMA rule engine in isolated mutable mode (fixture-equivalence tested) and GOLD-001 momentum variants. The macro-filtered variant is fail-closed until a verified calendar is available. Stress slippage and fees are illustrative; actual broker costs, financing, volume and margin remain to be checked.

Promotion policy: archive integrity, session coverage, warm-up, >=100 closed trades, positive return, profit factor >=1.2, <=3% drawdown, outperform cash and SMA, positive stressed-cost result, independently reviewed point-in-time calendar and contract specs, independent validation. Passing these permits review for a prospective paper trial only. A subsequent forward test is separate. No report, imported file, or prompt enables live trading. The current API only displays gate decisions from internally registered replay records; browser imports are unverified. The archive is separate from live broker observations. Archive/replay files stay private on disk; metadata belongs in the research register.

## Experimental demo basket

Stop the current demo before starting another. In the right-hand control panel select Demo, a connected USD MT5 demo wallet, and All (five fixed GOLD candidates) or choose a single strategy in the dropdown. Enter at least $100 per strategy, review the multiplied session total and confirm. The server installs five owner-scoped immutable candidate revisions, then allocates the entire virtual budget across five independent persistent paper legs. The server automatically installs the owner-scoped candidate presets when selected; no separate installation step. Auto keeps its separate evidence-ranked pool and reserves the per-strategy budget for up to three slots. No MT5 order is submitted. The candidates use the tested price-only research configs, modeled commission/slippage, and virtual fractional sizing. If the paired connector has uploaded recent complete H1 and M1 broker bid OHLC, the start action warms indicators from that owner-scoped archive only (H4 and M15 assembled from complete constituent bars). No historical fills are simulated. Otherwise a cold start needs 50 closed H4 bars, 50 H1 and 28 M15 bars from observed quotes; no historical candles are fabricated. No macro calendar is currently claimed. Strategy groups show warm-up progress and actual paper P&L.

Auto remains distinct: experimental presets cannot be approved or selected for Auto. Only owner-scoped completed paper approvals with at least 10 ledger trades, positive net P&L and PF >= 1.2 qualify, subject to market/risk filters; no fixture-only strategy qualifies. This is a screening rule, not proof of live profitability. Auto ranks historical evidence and current market suitability; no eligible candidate means wait. Existing open positions are not rotated. Live trading remains disabled.
