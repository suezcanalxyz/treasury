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
