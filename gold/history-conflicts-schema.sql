-- Preserve conflicting native observations, without cross-account or public data access.
CREATE TABLE IF NOT EXISTS treasury.account_candle_conflict (
 connection_id uuid NOT NULL REFERENCES treasury.treasury_mt5_connection(id),
 symbol text NOT NULL CHECK(symbol IN ('XAUUSD','XAGUSD')),
 resolution text NOT NULL CHECK(resolution IN ('M1','M15','H1')),
 bar_at timestamptz NOT NULL,
 original jsonb NOT NULL, incoming jsonb NOT NULL,
 detected_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(connection_id,symbol,resolution,bar_at,incoming)
);
ALTER TABLE treasury.account_candle_conflict ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON treasury.account_candle_conflict FROM PUBLIC,anon,authenticated,treasury_app;
GRANT SELECT,INSERT ON treasury.account_candle_conflict TO treasury_app;
-- Trusted application role only. Caller must enforce connection ownership or paired credential.
DROP POLICY IF EXISTS candle_conflict_server ON treasury.account_candle_conflict;
CREATE POLICY candle_conflict_server ON treasury.account_candle_conflict TO treasury_app USING(true) WITH CHECK(true);
