-- Deploy with the private-history API release; no live migration has been applied.
-- These changes target existing scoped tables; no wallet/ingestion schema changes.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';
DROP POLICY IF EXISTS arena_team_history_read ON treasury.gold_arena;
DROP POLICY IF EXISTS strategy_observation_read ON treasury.strategy_observation;
CREATE POLICY strategy_observation_read ON treasury.strategy_observation
FOR SELECT TO treasury_app USING (
  NULLIF(current_setting('treasury.lab_subject', true), '') IS NOT NULL
  AND (
    author_subject = NULLIF(current_setting('treasury.lab_subject', true), '')
    OR (COALESCE(payload->>'kind', '') <> 'trade_review' AND NOT (payload ? 'tradeReview'))
  )
);
COMMIT;
