# Treasury multi-account audit — 2026-11-29

Scope: production branch fb0dfd0e29418c31f9e88d80a11fd3cc808ad355, live Treasury schema metadata and aggregate integrity checks, isolated worktree. No production session impersonation, wallet updates, real orders, or changes to membership.

## Verified findings

- Missing profile: studio.js referenced undefined team, causing the error renderer to use a legacy Republic nickname. Replace fallback with authenticated-subject directory lookup and neutral error nickname; reject absent subject.
- New invite redemption previously created membership only, not a user profile. Insert the profile in the same SQL statement, using validated invited nickname or neutral member label. Preserve existing profile.
- Directory UNION previously allowed invite name to overwrite chosen nickname without explicit ordering. Explicit precedence now favors saved profile.
- Live aggregate checks: zero mismatched invitation identities, device/connection owners, demo/connection owners, draft/revision owners, enabled members without profiles. These checks do not prove absence of access-control vulnerabilities.
- 44 Treasury tables, 14 with RLS. anon and authenticated have no schema usage and no table SELECT privilege; treasury_app has schema usage, 43 readable tables, no BYPASSRLS. Private data isolation is still partly dependent on server-side predicates.
- Reviewed browser session, member enrollment and revocation, account overview, studio, draft writes, arena, market, history, and local research snapshot call sites. Own wallet and active arena queries use authenticated subject. Shared strategy drafts and observations are deliberately visible to members; writes/archive are owner-scoped where checked.
- Completed paper sessions and their details are team-visible in demo-history.mjs and arena.js; detailed allocation, P&L, trade lists, breakdowns and learning diagnostics may be returned. This is distinct from a private wallet but requires explicit privacy policy; do not silently change collaborative history semantics.
- Library review permits another member to approve a revision for demo, and membership is binary, not role-scoped. No contributor-only guarantee. Paper approval is not authorization to execute real orders.
- Private AI research snapshots use subject-filtered queries; local research nodes are owner/token scoped in reviewed code. Full endpoint and credential lifecycle adversarial tests remain outstanding.

## Next release gates

1. Define workspace capabilities (contributor, reviewer, admin) and enforce in server handlers and database; no automatic role escalation.
2. Separate private wallet/account/trade details from explicitly shared, sanitized strategy performance; decide whether historical trade samples can be shared with consent.
3. Introduce transaction-scoped subject + RLS for private tables after auditing worker access patterns, then test using actual treasury_app on a non-production database. Avoid blanket enabling RLS on production, which can break ingestion.
4. Test two authenticated accounts using their own browser sessions: view/edit/delete draft, wrong-owner ID, wallet/connection, session, history, snapshot, node token, support, expired/revoked credentials and roles. Do not use real broker orders.
5. Add invite provisioning E2E and ensure callback destination remains the product; separate identity email flow from authorization.
6. Re-run tests, inspect deployment, then verify Wajdi's own UI with his confirmation.

Current change set fixes profile defaults, provisioning and nickname precedence. It does not implement role separation or new database policies.
