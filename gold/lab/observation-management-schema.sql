BEGIN;
ALTER TABLE treasury.strategy_observation ADD COLUMN IF NOT EXISTS archived_at timestamptz;
GRANT UPDATE (archived_at) ON treasury.strategy_observation TO treasury_app;
DROP POLICY IF EXISTS strategy_observation_archive ON treasury.strategy_observation;
CREATE POLICY strategy_observation_archive ON treasury.strategy_observation FOR UPDATE TO treasury_app
USING (author_subject=nullif(current_setting('treasury.lab_subject',true),''))
WITH CHECK (author_subject=nullif(current_setting('treasury.lab_subject',true),''));
ALTER TABLE treasury.strategy_draft ADD COLUMN IF NOT EXISTS archived_at timestamptz;
GRANT UPDATE (archived_at) ON treasury.strategy_draft TO treasury_app;
COMMIT;
