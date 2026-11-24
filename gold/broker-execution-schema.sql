-- Staged broker execution schema. Do not apply to production until the
-- demo bridge has been tested against a real MT5 terminal.
CREATE TABLE IF NOT EXISTS treasury.broker_execution_session (
 id uuid PRIMARY KEY, author_subject text NOT NULL, connection_id uuid NOT NULL REFERENCES treasury.treasury_mt5_connection(id),
 device_id uuid NOT NULL REFERENCES treasury.treasury_mt5_device(id),
 environment text NOT NULL CHECK(environment IN ('demo','live')),
 strategy_id uuid NOT NULL, revision integer NOT NULL,
 capital_usd numeric NOT NULL CHECK(capital_usd>=100),
 magic bigint NOT NULL CHECK(magic>0),
 status text NOT NULL DEFAULT 'requested' CHECK(status IN ('requested','running','stopping','stopped','attention')),
 requested_at timestamptz NOT NULL DEFAULT now(), armed_until timestamptz,
 last_heartbeat_at timestamptz, stopped_at timestamptz,
 engine_state jsonb NOT NULL DEFAULT '{}'::jsonb, broker_state jsonb,
 attention_reason text,
 FOREIGN KEY(strategy_id,revision) REFERENCES treasury.treasury_strategy_revision(strategy_id,revision)
);
CREATE UNIQUE INDEX IF NOT EXISTS broker_execution_one_active ON treasury.broker_execution_session(connection_id) WHERE stopped_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS broker_execution_magic ON treasury.broker_execution_session(magic);
CREATE TABLE IF NOT EXISTS treasury.broker_execution_command (
 id uuid PRIMARY KEY, session_id uuid NOT NULL REFERENCES treasury.broker_execution_session(id),
 action text NOT NULL CHECK(action IN ('open','close')),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','claimed','succeeded','rejected','uncertain','canceled')),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
 claimed_at timestamptz, completed_at timestamptz, result jsonb
);
CREATE UNIQUE INDEX IF NOT EXISTS broker_execution_one_inflight ON treasury.broker_execution_command(session_id) WHERE state IN ('pending','claimed');
CREATE INDEX IF NOT EXISTS broker_execution_history ON treasury.broker_execution_command(session_id,created_at DESC);
REVOKE ALL ON treasury.broker_execution_session,treasury.broker_execution_command FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON treasury.broker_execution_session,treasury.broker_execution_command TO treasury_app;
