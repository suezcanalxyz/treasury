-- Staged migration for isolated test database. Requires native-demo-schema.sql.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='15s';
CREATE TABLE treasury.vembit_mark (
 symbol text NOT NULL CHECK(symbol IN ('XAUUSD','XAGUSD','EURUSD','GBPUSD','NAS100','SPX500','US30')),
 observed_at timestamptz NOT NULL,
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 mark numeric NOT NULL CHECK(mark>0 AND mark<'Infinity'::numeric),
 PRIMARY KEY(symbol,observed_at),
 CHECK(observed_at<=received_at)
);
CREATE TABLE treasury.vembit_candle (
 symbol text NOT NULL CHECK(symbol IN ('XAUUSD','XAGUSD','EURUSD','GBPUSD','NAS100','SPX500','US30')),
 resolution text NOT NULL CHECK(resolution IN ('1m','5m','15m','1h','4h','1d')),
 bar_at timestamptz NOT NULL,
 closed_at timestamptz NOT NULL,
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 o numeric NOT NULL CHECK(o>0 AND o<'Infinity'::numeric),
 h numeric NOT NULL CHECK(h>0 AND h<'Infinity'::numeric),
 l numeric NOT NULL CHECK(l>0 AND l<'Infinity'::numeric),
 c numeric NOT NULL CHECK(c>0 AND c<'Infinity'::numeric),
 volume numeric CHECK(volume>=0 AND volume<'Infinity'::numeric),
 PRIMARY KEY(symbol,resolution,bar_at),
 CHECK(h>=greatest(o,l,c) AND l<=least(o,c)),
 CHECK(closed_at=bar_at+CASE resolution WHEN '1m' THEN interval '1 minute' WHEN '5m' THEN interval '5 minutes' WHEN '15m' THEN interval '15 minutes' WHEN '1h' THEN interval '1 hour' WHEN '4h' THEN interval '4 hours' ELSE interval '1 day' END),
 CHECK(closed_at<=received_at)
);
ALTER TABLE treasury.vembit_mark ENABLE ROW LEVEL SECURITY;
ALTER TABLE treasury.vembit_candle ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON treasury.vembit_mark,treasury.vembit_candle FROM PUBLIC,anon,authenticated,treasury_app;
GRANT SELECT ON treasury.vembit_mark,treasury.vembit_candle TO treasury_app;
CREATE POLICY vembit_mark_server_read ON treasury.vembit_mark FOR SELECT TO treasury_app USING (true);
CREATE POLICY vembit_candle_server_read ON treasury.vembit_candle FOR SELECT TO treasury_app USING (true);
-- Provision the separate ingestion role and narrowly scoped INSERT policies
-- during staging. Do not grant writes to the app/browser or user subjects.
COMMIT;
