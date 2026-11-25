# Intrabar paper research

Three new experimental candidates, independent of the 29 existing Adaptive definitions. Select Intrabar only, other families, or All (32). No global profile selector for new sessions; older sessions keep their persisted definitions. Historical Baseline and Optimized replay controls remain available in CLI. The server still stores sampled quotes and advances the arena on 30-second checkpoints, processing them in timestamp order; decisions can occur at 5-second quote intervals within candles, but are simulated at observed quote time, not real-time execution or latency guarantees. No VM is used. Do not deploy a broker execution worker.

Replay on a verified manifest using existing archive tooling:

```sh
node gold/lab/arena-replay.mjs --manifest path/to/manifest.json --from 2025-01-22T00:00:00Z --split 2025-02-24T00:00:00Z --to 2025-04-01T00:00:00Z --out intrabar.json --intrabar-only --sample-2s
node gold/lab/arena-replay.mjs --manifest path/to/manifest.json --from 2025-01-22T00:00:00Z --split 2025-02-24T00:00:00Z --to 2025-04-01T00:00:00Z --out all.json --intrabar-all --sample-2s
```

Use --adaptive --sample-2s as matched existing control; add --stress for modeled adverse costs. First observed tick per two-second bucket approximates sampling, not actual connector latency. Raw tick mode omits --sample-2s. Each segment warms up on real observations for three minutes after reset. No future quotes, no fabricated bars. Per-leg $100–10,000 virtual capital, at most five daily entries, 0.10% risk cap per leg before adaptive scaling; portfolio limits unchanged. All increases allocated virtual capital relative to 29 strategies; compare normalized and equal-allocated-capital results, not just raw PnL. No established profitability. Run historic trials on GitHub hosted runners only; avoid duplicate jobs or shared SeaCommons VM.
