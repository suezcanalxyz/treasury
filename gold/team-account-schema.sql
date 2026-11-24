-- Account-scoped Treasury data and explicit workspace invitations.
CREATE TABLE IF NOT EXISTS treasury.workspace_member (
 subject text PRIMARY KEY, enabled boolean NOT NULL DEFAULT true,
 added_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS treasury.account_quote (
 connection_id uuid PRIMARY KEY REFERENCES treasury.treasury_mt5_connection(id),
 symbol text NOT NULL CHECK(symbol='XAUUSD'),
 bid numeric NOT NULL CHECK(bid>0), ask numeric NOT NULL CHECK(ask>=bid),
 tick_at timestamptz NOT NULL, received_at timestamptz NOT NULL DEFAULT now(),
 device_id uuid NOT NULL REFERENCES treasury.treasury_mt5_device(id)
);
CREATE TABLE IF NOT EXISTS treasury.account_quote_history (
 connection_id uuid NOT NULL REFERENCES treasury.treasury_mt5_connection(id),
 symbol text NOT NULL CHECK(symbol='XAUUSD'),
 tick_at timestamptz NOT NULL, bid numeric NOT NULL CHECK(bid>0),
 ask numeric NOT NULL CHECK(ask>=bid),
 PRIMARY KEY(connection_id,symbol,tick_at)
);
ALTER TABLE treasury.treasury_demo ADD COLUMN IF NOT EXISTS connection_id uuid REFERENCES treasury.treasury_mt5_connection(id);
CREATE UNIQUE INDEX IF NOT EXISTS treasury_one_demo_per_owner ON treasury.treasury_demo(author_subject) WHERE stopped_at IS NULL;
-- Paired sessions are scoped to connection and author; retain at most one legacy unbound session.
CREATE UNIQUE INDEX IF NOT EXISTS treasury_one_legacy_demo ON treasury.treasury_demo ((true)) WHERE stopped_at IS NULL AND connection_id IS NULL;
-- Remove the legacy global guard only after the account-scoped engine is deployed.
REVOKE ALL ON treasury.workspace_member,treasury.account_quote,treasury.account_quote_history FROM PUBLIC,anon,authenticated;
GRANT SELECT ON treasury.workspace_member TO treasury_app;
GRANT SELECT,INSERT,UPDATE ON treasury.account_quote TO treasury_app;
GRANT SELECT,INSERT ON treasury.account_quote_history TO treasury_app;

CREATE TABLE IF NOT EXISTS treasury.workspace_invite (
 email text PRIMARY KEY CHECK(email=lower(email) AND length(email) BETWEEN 3 AND 254),
 added_by text NOT NULL, added_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '7 days',
 redeemed_at timestamptz, redeemed_by text
);
REVOKE ALL ON treasury.workspace_invite FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON treasury.workspace_invite TO treasury_app;
GRANT INSERT,UPDATE ON treasury.workspace_member TO treasury_app;
ALTER TABLE treasury.treasury_demo ADD COLUMN IF NOT EXISTS stop_requested_at timestamptz;
CREATE TABLE IF NOT EXISTS treasury.paper_trade_ledger (
 trade_key text PRIMARY KEY, demo_id uuid NOT NULL REFERENCES treasury.treasury_demo(id),
 strategy_id uuid NOT NULL, revision integer NOT NULL,
 opened_at timestamptz NOT NULL, closed_at timestamptz NOT NULL,
 trade jsonb NOT NULL CHECK(jsonb_typeof(trade)='object'),
 FOREIGN KEY(strategy_id,revision) REFERENCES treasury.treasury_strategy_revision(strategy_id,revision)
);
CREATE INDEX IF NOT EXISTS paper_trade_ledger_by_session ON treasury.paper_trade_ledger(demo_id,closed_at DESC);
REVOKE ALL ON treasury.paper_trade_ledger FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON treasury.paper_trade_ledger TO treasury_app;
