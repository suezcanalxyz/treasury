# Treasury paper research: matched-risk validation

No live orders. Do not run this research on SeaCommons infrastructure. Use an isolated Treasury research machine or ephemeral CI with authorized data. Do not commit broker credentials, account history, or raw archives to this public repository.

## Three arms

Run the same verified manifest and UTC boundaries for the baseline, `--v2-matched`, and `--v2` using `npm run gold:arena-replay -- --manifest <file> --from <ISO> --split <ISO> --to <ISO> --out <unique-report.json>`. The matched challenger preserves original nominal risk budgets and daily/drawdown caps while changing signal and exit rules. The exploratory challenger changes risk too, so its return is not evidence of superior signals. Use separate outputs. The archive is third-party and fractional unlevered sizing is hypothetical. A replay report is not a live or broker-lot approval.

## Evaluation

Compare each ID only across identical manifest digest, dates and capital. Record trades, net expectancy, profit factor, drawdown, reject reasons, open positions, and costs. Separate closed-trade results from mark-to-market at period boundaries. Never rank zero-trade strategies as winners. Inspect costs as a fraction of target and ATR, and evaluate under worse spreads/slippage before promotion. Investigate SC-01 (M1/M5 confirmation), TR-01 (pullback), and opening range retests first; this is a hypothesis, not a profitability claim. Event, intermarket and futures VWAP strategies stay blocked without timestamped external evidence.

Use chronological development, validation and untouched forward paper periods; previously inspected dates are not independent OOS. Require adequate sample size (at least 100 closed trades per candidate as a screening threshold), positive net expectancy, PF >= 1.2, drawdown <= 3%, positive cost stress, and evidence of superiority to baseline and cash. Account for repeated testing across 29 hypotheses. Do not promote on aggregate PnL or a handful of trades. Keep all trials, including rejected variants. Verify broker contract, calendar, timestamp normalization, gap handling, and actual spread/commission before any paper promotion. Production and broker execution are outside scope.

The demo UI defaults to V2 matched risk, using the active baseline revision's nominal risk budget for each selected ID. The higher-risk arm remains an explicitly labeled optional paper experiment; it is not a recommended risk budget. The default API remains baseline for backwards compatibility.
