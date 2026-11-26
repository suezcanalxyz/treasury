# Refined V5: prospective paper experiment

## Verified historical checkpoint

Original candidate commit: 5a7b664a4fca55f8fabbb1de239c6e19911ddc43.
GitHub Actions run: https://github.com/suezcanalxyz/treasury/actions/runs/45830118806
Both replay jobs completed successfully. Artifacts 15122806304 and 15122107700.
The following totals are sums of the four independent period-end marked-equity
differences from USD 3,200 per period (32 x USD 100). All period-end open counts
were zero. These are not compounded returns or broker execution.

| Arm | Closed trades | Aggregate paper P&L USD |
| --- | ---: | ---: |
| Control | 555 | -5.448582 |
| V5 | 349 | -3.757094 |
| Control stressed | 399 | -4.331042 |
| V5 stressed | 209 | -0.928165 |

Later-period examples from the job logs, not exhaustive per-ID data:
- 2026 Nov V5 TR-03: 4 trades, 75% wins, PF 2.73236; stress 4 trades, 75%, PF 2.34601.
- 2026 Nov V5 TR-01: 17 trades, 58.82% wins, PF 1.19511; stress 17 trades, 64.71%, PF 1.31546.
- 2025 Oct V5 BO-06: 15 trades, 53.33% wins, PF 1.58004; stress 15 trades, 53.33%, PF 1.53067.
- Full per-ID artifacts have not been independently extracted in this checkpoint.
- No independent holdout; sampled archive at two seconds; no macro/external evidence.
- Reduced trade count can explain lower aggregate loss. Do not infer positive expectancy
  or a causal contribution of any individual bundled change.

## Next demo

Explicitly select Refined V5 · experimental in the Paper profile field before
starting a new virtual demo. Adaptive V4 remains the default control.
Preparation and start use the same selected variant. Definitions are frozen in
the new session; existing sessions are not migrated. All 32 candidates have
autoEligible/liveEligible false, existing risk caps, and external evidence gates.
No broker order capability. This is prospective data collection, not a promotion
or a profitable-strategy claim. Keep the same virtual capital and selected IDs
when comparing separately collected V4 and V5 sessions. Preserve history and
track data gaps, decision reasons, MFE/MAE, fees and closed-trade metrics.
