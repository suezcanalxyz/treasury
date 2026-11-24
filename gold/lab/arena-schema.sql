CREATE TABLE IF NOT EXISTS treasury.gold_arena (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 author_subject text NOT NULL,
 connection_id uuid NOT NULL REFERENCES treasury.treasury_mt5_connection(id),
 started_at timestamptz NOT NULL DEFAULT now(),
 stopped_at timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now(),
 state jsonb NOT NULL CHECK(jsonb_typeof(state)='object')
);
CREATE UNIQUE INDEX IF NOT EXISTS gold_arena_active_owner_idx ON treasury.gold_arena(author_subject) WHERE stopped_at IS NULL;
CREATE INDEX IF NOT EXISTS gold_arena_owner_started_idx ON treasury.gold_arena(author_subject,started_at DESC);
ALTER TABLE treasury.gold_arena ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON treasury.gold_arena FROM PUBLIC,anon,authenticated,treasury_app;
GRANT SELECT,INSERT,UPDATE ON treasury.gold_arena TO treasury_app;
DROP POLICY IF EXISTS arena_owner_read ON treasury.gold_arena;
CREATE POLICY arena_owner_read ON treasury.gold_arena FOR SELECT TO treasury_app USING (author_subject=nullif(current_setting('treasury.lab_subject',true),''));
DROP POLICY IF EXISTS arena_owner_insert ON treasury.gold_arena;
CREATE POLICY arena_owner_insert ON treasury.gold_arena FOR INSERT TO treasury_app WITH CHECK (author_subject=nullif(current_setting('treasury.lab_subject',true),''));
DROP POLICY IF EXISTS arena_owner_update ON treasury.gold_arena;
CREATE POLICY arena_owner_update ON treasury.gold_arena FOR UPDATE TO treasury_app USING (author_subject=nullif(current_setting('treasury.lab_subject',true),'')) WITH CHECK (author_subject=nullif(current_setting('treasury.lab_subject',true),''));
COMMENT ON TABLE treasury.gold_arena IS 'Owner-scoped, virtual independent strategy experiments; not execution or promotion evidence.';
