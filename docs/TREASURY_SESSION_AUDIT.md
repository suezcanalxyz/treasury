# 32-strategy session audit — pre-registered research

Base: 2c7bd25bac200785333f52b64348ac3a7630d17a. Paper only. No production promotion, no broker orders, no SeaCommons resources, no private quotes or ledger in this public repository.

## Hypotheses and independent arms

Run the same 32 definitions, same sample cadence, same capital and risk limits, same dates, same costs, with one arm at a time:
- diagnostic: unchanged decisions; measures rejection funnels, observed quote gaps and marked peak-to-trough drawdown.
- cost: enforce the smaller of the configured per-strategy cost cap and the existing Adaptive 22% cap on Adaptive entries. This is not a relaxation.
- micro: SC-01 additionally requires the existing closed M1 micro trend confirmation; M5 context remains required.
- intrabar: SC-01 additionally requires observed contiguous 180s samples and a same-side IB-02 pullback signal. Compare separately, not an automatic adoption of Intrabar.
- breakout: BO-06 requires a prior closed breakout and subsequent closed retest, with no opposing local or higher trend. No interpolation or future bar.
- range: SC-02/03 may test a genuinely local range with weak higher trend (EMA gap <= .75 higher ATR); entry must align with that higher trend. Do not change geographic/volatility guards.
- combined: cost + micro + breakout + range. Intrabar is deliberately separate to measure incremental effects.

These thresholds are hypotheses, not calibrated optimal values. No risk increase or daily trade cap change. No new globally selectable strategy profile. The research arm is accepted only by the historical replay CLI, and never by the active arena state.

## Per-strategy work register

| ID | Research priority | This branch |
|---|---|---|
| TR-01 | Separate trend pullback/continuation and evaluate displacement and context | Diagnostic + configured cost cap arm |
| TR-02 | Asian desk and closed-bar continuity | Diagnostic + cost arm |
| TR-03 | US late context and directional confirmation | Diagnostic + cost arm |
| TR-04 | M15/H1 context coherence | Diagnostic + cost arm |
| MR-01 | US range eligibility and cost | Diagnostic + cost arm |
| MR-02 | Asia range eligibility and cost | Diagnostic + cost arm |
| MR-03 | RSI exhaustion/reentry in range | Diagnostic + cost arm |
| MR-04 | Exchange volume VWAP and observed futures basis | Remain blocked without verified evidence |
| BO-01 | Tokyo opening range continuity and retest | Diagnostic; unchanged ORB |
| BO-02 | Shanghai ORB cost stress and sample | Diagnostic; unchanged ORB |
| BO-03 | London ORB continuity | Diagnostic; unchanged ORB |
| BO-04 | NY opening window | Diagnostic; unchanged ORB |
| BO-05 | Dubai opening window | Diagnostic; unchanged ORB |
| BO-06 | Compression breakout/retest and local direction | Breakout arm + cost arm; gap attribution |
| FB-01 | Sweep/reentry vs continuation | Diagnostic + cost arm |
| FB-02 | Asian low rejection | Diagnostic + cost arm |
| FB-03 | US high rejection | Diagnostic + cost arm |
| EV-01 | CPI/PCE actual + timestamped pre-release consensus | Remain blocked |
| EV-02 | NFP actual + timestamped pre-release consensus | Remain blocked |
| EV-03 | FOMC release and observed reaction | Remain blocked |
| SC-01 | Configured cost, micro trend, sampled intrabar timing | Three independent entry arms |
| SC-02 | Local range vs weak higher trend | Range + cost arms |
| SC-03 | Local sweep vs weak higher trend | Range + cost arms |
| SW-01 | Trend persistence and hold coverage | Diagnostic + cost arm where Adaptive path used |
| SW-02 | Donchian trend and continuity | Diagnostic; unchanged Donchian |
| SW-03 | H1/H4 coherence | Diagnostic + cost arm where Adaptive path used |
| IM-01 | Synchronized USD and Treasury yields | Remain blocked |
| IM-02 | Verified silver observation / known timestamps | Existing evidence gate unchanged; no synthetic confirmation |
| IM-03 | Futures, basis and synchronized return | Remain blocked |
| IB-01 | Attribute momentum rejection conditions | Diagnostics only; unchanged signal |
| IB-02 | Pullback independent validation | Frozen control |
| IB-03 | Range rejection independent validation | Frozen control |

The register is not a claim that every strategy now has a new signal definition. Non-priority strategies retain their actual rules; diagnostic results should motivate distinct revisions rather than a uniform parameter sweep. Pre-filter desk, evidence, and risk rejections remain in the original per-leg decision counters; the new signal funnel counts evaluated signals only, not skipped ticks. Intrabar rejection categories can overlap. Gap counts include closures unless independently classified. The maximum drawdown field is the largest observed marked peak-to-trough decline, not a guaranteed bound across missing samples.

## Reproduce

Use a verified public archive manifest. Do not place broker data on the public repository. Use GitHub-hosted runners or an authorized Treasury-only research space.
```sh
node gold/lab/arena-replay.mjs --manifest archive/manifest.json --from <UTC> --split <UTC> --to <UTC> --out diagnostic.json --intrabar-all --sample-2s --audit-arm diagnostic
```
Repeat with one other arm, and with --stress. A sampled replay approximates observed cadence, not execution latency. Compare raw ticks and sampled quotes, without repeatedly tuning on the already reused 2025–26 windows. Use new/prospective or independently sourced data and preregister calendar, costs and cutoff before observing results.

Each report contains per-window sessionAudit (feed gaps, marked drawdown, signal reasons and per-ID/version/regime closed-trade totals, entry-hour buckets, exits, net R, MFE/MAE, duration, modeled fees). Fee and slippage fields are model-based; entry-cost estimate includes spread and modeled round-trip costs, so do not sum these overlapping measures. Reports reset capital at split; never chain percentages. Existing recent ledger is capped, whereas audit aggregates accumulate every close in each phase. No change to position sizing, daily limits, exit behavior or historical controls. Gap exits use observed fills, not retroactive stop fills.

## Future learning and evidence

Do not transfer a learned scale into active snapshots. Persist aggregate statistics only in authorized private storage, keyed by strategy ID, immutable definition/version/config hash, regime, source, disjoint window and replay arm. Deduplicate windows before pooling; maintain sample sizes and separate train/validation/prospective samples. The audit aggregates are inputs to that work, not yet a persistent memory store. Data receipt timestamps must be prospective and append-only, never backfilled. External strategies require verified event/consensus timestamps or synchronized numerical series and exchange volume; no headline-derived order signals. No connector or schema changes in this PR.

Promotion requires >=100 closed trades per ID, positive net expectancy, PF >=1.2, max marked DD <=3%, positive cost stress, improvement against matched control, independent/prospective validation and explicit human approval. Unit tests and CI are technical verification only. No automatic promotion.
