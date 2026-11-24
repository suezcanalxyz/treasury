# Treasury Team Desk — collaborative workspace RFC

Status: design proposal; **no schema migration, authentication change, or trading authorization is deployed by this document**.

## Decision
One shared Treasury team owns the XAUUSD strategy library and its revisions. Member identity is a verified Suez Identity `sub`, with an optional display nickname. The central MT5 Demo connection only provides read-only market data. The broker login, credential, live broker positions and balance must not be made available to general team members. Paper portfolio results are workspace-visible; live trading remains disabled.

## Existing implementation and constraints
- `gold/auth.js`: `isTreasuryAdmin()` requires the exact admin subject and verified email; `adminSubjectForRequest()` verifies an encrypted session against `TREASURY_ADMIN_SUBJECT`. All application endpoints currently depend on this admin gate.
- `treasury.treasury_strategy_revision`: immutable `(strategy_id,revision)` PK and `author_subject`/nickname attribution; current actions filter by author on save/start.
- `treasury.treasury_demo`: global singleton active-session index, and `api/gold/quote.js` processes only the first active demo.
- `api/gold/market.js`: authenticated, broker-independent market snapshot.
- Existing notes, annotations, evidence and strategy analysis must remain mapped to their exact immutable strategy revision.

## Access model (must be implemented before team invitations)
1. `treasury.team` (uuid PK, slug unique), with a provisioned default Treasury workspace.
2. `treasury.team_member` (team_id, subject), status (invited / active / revoked), role (owner / editor / analyst / viewer), timestamps. Grant access only after Suez Identity issuer-verified OIDC subject and membership check from server-managed DB. Email is only a display/invitation property, never the authorization key.
3. `treasury.team_strategy` (strategy_id PK, team_id, created_by_subject, lifecycle: draft / review / approved / archived) mapping existing strategy IDs to the default team in an idempotent, audited migration. Do not edit or rewrite historical `treasury_strategy_revision.author_subject`.
4. Central `treasury.team_activity` immutable append-only event log (team_id, actor_subject, object_type, object_id, event_type, revision, metadata, recorded_at). Store no secrets or complete sensitive payloads. Chronological feed and notifications based on this record.
5. Dedicated API authorization middleware `requireTeamMember(req, teamId, role)` for **every** read and mutation route, including files/images and analysis. Explicitly deny nonmembers rather than silently falling back to admin.
6. Owner-only permissions to manage membership, market source, ingestion keys, deployment and bot activation. Editors can create drafts, propose revisions and comment; analysts can comment and run permitted demo tests; viewers read only. Only owners can approve or start shared paper portfolios initially; real execution is out of scope.
7. CSRF and secure cookie handling must be retained across all POST routes. Every write records the verified actor.

## Collaborative strategy lifecycle
- Team strategy = stable strategy_id with ordered immutable revisions, each with `author_subject`, nickname snapshot and created_at.
- Save must atomically verify `base_revision = latest_revision` before committing `latest + 1`. On conflict return HTTP 409, show a diff and require explicit human merge; never overwrite a teammate's changes.
- Comments and annotations carry `strategy_id` + `revision` + author + timestamp. Threaded comments may point to a chart time/price or an exact parameter. Edits to comments create auditable history; don't silently alter or delete previous comments.
- A proposed change is not an approved executable rule. Require review/approval for revisions used in shared demo, with a clear approval actor and time.
- Demo runs pin a frozen strategy revision and configuration; updates to the draft never change the rules of an already-running demo.
- Shared library supports team search, status, author, last update and revision comparison, plus an activity panel: “revision proposed”, “approved”, “demo started/stopped”, “feed offline”, “results available”.

## Demo portfolio semantics
- Market feed is one centrally sourced, clearly attributed quote stream. No personal account balance/positions are exposed.
- One team paper portfolio per deliberate session, or named parallel experiments owned by team (future). Do not introduce implicit user portfolio duplication.
- Rename the global singleton `treasury_one_demo` constraint deliberately only when the execution worker and locks are migrated. Existing `api/gold/quote.js` picks one demo: a future multi-portfolio model must iterate the intended eligible sessions with row-level locks, idempotency and bounded processing; no accidental cross-session or cross-team fills.
- On feed outage, all paper bots freeze; show stale status rather than using indicative `Gold API` reference data for fills.
- Keep P&L and capital strictly *virtual*. Separate research scoring from realized broker trades.

## Realtime and updates
Phase 1: durable activity table + 5–15s foreground polling with `since` cursor, pagination and deduplication. Phase 2: SSE or managed realtime provider with auth, reconnection, and resync; never depend on transient push events for audit.
UI: “TEAM STRATEGIES” left panel, detail with “Overview | Revisions | Discussion | Tests”, and right “TEAM UPDATES” with newest changes and feed health. Display who changed what and when; a user can watch a strategy without copying it.

## Safe migration and rollout (not executed)
A. Backup and inventory current single-admin strategies, results, evidence, and FK relationships; confirm table grants and deployed schema.
B. Create additive team membership, team-strategy mapping and activity tables, with indexes and grants only to `treasury_app`; preserve old read/write routes in admin-only mode.
C. Add authenticated subject-based membership checks; test unauthenticated/unknown/revoked/role denied cases on every API, including image access.
D. Backfill all existing strategy_id into the default team; verify row counts and FKs, no owner/author changes.
E. Release shared read library + activity feed behind server-controlled feature flag. Verify author attribution, notes and screenshots. Only then enable editor permissions and conflict-safe writes.
F. Enable shared team demo management and test the ingestion lock/candle/portfolio path on real read-only MT5 broker quotes.
G. Audit per-endpoint authorization and performance, then invite colleagues through Suez Identity. No broker password, MT5 bridge secret or feed API key is available to members.

## Acceptance criteria
- Two distinct verified team subjects view exactly one shared strategy and the same immutable revision list.
- Editor A and Editor B simultaneously save from the same base: one wins and the other gets 409 with no lost update.
- Actor attribution and team activity are durable and ordered.
- Revoked/unknown users receive 403 for library, strategy images, notes, demos, and activity.
- Any paper session can be replayed with its pinned revision and input quote timestamps.
- Broker feed offline freezes new entries; reference-only price never triggers paper orders.
- Team members cannot see MT5 login/password, quote/bridge secrets, or real broker balance.
- Existing admin strategies, evidence and historical demo performance remain retrievable after migration.
