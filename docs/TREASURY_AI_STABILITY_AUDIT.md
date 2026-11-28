# Treasury AI stability audit

## Findings and corrections

| Area | Finding | Change |
| --- | --- | --- |
| Launcher and agent | The workstation profile saved qwen3:4b. The running PowerShell agent was v0.6 with qwen3:1.7b, while the installed launcher was v0.7.8. The manual setup command still selected v0.6. | Point the manual setup command to the pinned v0.9 agent. The drawer shows the model last reported by the active agent. Changing model requires restarting the old terminal and launching the saved plan. |
| AI status | Queue, pickup and answer timestamps existed, but the drawer showed a single processing label. | Show the current model, recent heartbeat and elapsed request time, with a timeline for queued, picked up and completed requests. Treat stale heartbeat during processing as waiting on the agent. |
| Hourly reports | The same prompt was issued every hour without checking whether relevant inputs changed. | Compare an evidence fingerprint against the previous completed brief. Reuse the previous proposal if evidence is unchanged and expose an explicit no-material-change summary. Provide the previous brief to the model when evidence changes. |
| Wallet and paper session | The account showed a wallet heartbeat and broker balance. Paper session figures could be read as the broker balance, particularly when switching wallets. | Show the session wallet separately, using the active paper session connection when present. Broker balance disappears if the wallet is offline. Paper capital and P&L retain their existing fields. |
| Chart archive | 30 days and 3 months used the same clock-calibration regime, then both auto-fit to its available data. The closed-market header and chart chose prices independently. | Use the longer native broker-time display archive with explicit source and coverage. Keep live analysis on calibrated UTC data. Reuse a stable, timestamped broker observation for the closed-market headline and chart price line. |

## Sources and operating limits

- The paired agent polls Treasury and uses an existing local OpenCode and Ollama process. With the browser closed, hourly jobs still require a running, opted-in agent. One active job per account protects the local queue.
- Chat uses a bounded snapshot and up to three previous completed exchanges. The snapshot includes user-scoped paper results and notes. It does not provide a general tool runner or unrestricted account exploration.
- Numeric market evidence uses observed MT5 bars and published FRED daily observations. Gold and silver correlations require aligned closed bars. Daily FRED comparisons use date-matched changes from series with different fixing times and publication lag.
- News inputs come from Google News RSS and Federal Reserve and ECB feeds. Headline reactions are descriptive. Feed failures and absent calibration should produce an explicit data gap.
- Strategy changes remain draft revisions with exact-value and ownership checks. No position or live strategy is changed by a model response.

## Remaining verification and design work

1. Upgrade and restart the real workstation agent. Confirm the expected model reports online, then measure send-to-answer latency on a normal question and an hourly brief.
2. Add explicit context-selection tools for date, strategy, trade, notes and source. Keep tool results tenant-scoped and add rendered citations that link back to chart bars or stored evidence.
3. Add a durable heartbeat while local inference runs and independent queueing of user chat and hourly jobs. The current heartbeat pauses during longer model calls.
4. Separate market regime detection and paper parameter proposals from predictive validation. Record sample windows, baseline, out-of-sample results, revisions and expiry before treating a suggestion as actionable.
5. Define whether scheduled jobs should remain tied to a running Windows node or run unattended on an always-on authorized host. Keep explicit controls for consent, scheduling and cancellation in either case.
