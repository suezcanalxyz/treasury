BEGIN;
ALTER TABLE treasury.workspace_invite ADD COLUMN IF NOT EXISTS display_name text;

DROP POLICY IF EXISTS arena_team_history_read ON treasury.gold_arena;
CREATE POLICY arena_team_history_read ON treasury.gold_arena FOR SELECT TO treasury_app
USING (
  stopped_at IS NOT NULL
  AND current_setting('treasury.team_history', true) = 'on'
  AND nullif(current_setting('treasury.lab_subject', true), '') IS NOT NULL
);
COMMIT;
