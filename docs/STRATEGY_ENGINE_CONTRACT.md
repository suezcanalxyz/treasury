# Shared strategy dispatch — phase 1
Paper and historical replay use the same Arena advancement function. The registry now routes price-only, intrabar and frozen legacy Gold adapters. Existing strategy IDs, versions, risk policies and state formats are preserved. Legacy Gold remains archived for new sessions. No broker orders or permissions are introduced.

## Adapter contract
- Register an engine name and synchronous adapter in code. User drafts are data, never executable code.
- Pass a reviewed, versioned strategy definition and causal market context with asOf, closedAt for every consumed bar, and feedReady.
- Return the existing signal result (side, reason, stop/target distances, costs and risk as applicable) or the legacy state transition (prev/next). The registry never grants live execution.
- Keep position sizing, fills and portfolio/session rules in the execution layer. For strategies with a different lifecycle (e.g. pending limit orders, partial exits), add a dedicated state transition adapter and verify it against the common replay and paper interfaces; do not silently substitute market entries.
- Unknown engines, missing/unclosed evidence and malformed results are blocked. Existing evidence-specific gates still apply upstream.

## Acceptance
Compare old/new adapter outputs on identical fixtures, validate causal timestamps, run the full test suite and replay on real archived data before any production change. New strategies require deterministic detection rules or explicitly supplied evidence, versioned assumptions, tests and a reviewed integration. This change is not a historical performance result.

## Remaining
A shared server-side market feed and automatic per-subject virtual account are phase 2; neither is delivered by this refactor. The legacy MT5 pairing dependency is unchanged. No special account privileges. Live provider integration remains separate.
