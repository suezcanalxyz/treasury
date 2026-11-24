CREATE TABLE IF NOT EXISTS treasury.strategy_observation (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), author_subject text NOT NULL,
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object' AND octet_length(payload::text)<=1100000),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS strategy_observation_created_idx ON treasury.strategy_observation(created_at DESC);
ALTER TABLE treasury.strategy_observation ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON treasury.strategy_observation FROM PUBLIC,anon,authenticated,treasury_app;
GRANT SELECT,INSERT ON treasury.strategy_observation TO treasury_app;
CREATE POLICY strategy_observation_read ON treasury.strategy_observation FOR SELECT TO treasury_app USING (nullif(current_setting('treasury.lab_subject',true),'') IS NOT NULL);
CREATE POLICY strategy_observation_insert ON treasury.strategy_observation FOR INSERT TO treasury_app WITH CHECK (author_subject=nullif(current_setting('treasury.lab_subject',true),''));
COMMENT ON TABLE treasury.strategy_observation IS 'Shared authorized Treasury team research observations, immutable JSON payload including optional screenshot. Not executable.';
