-- Staged schema proposal; apply only in a test database after review.
-- Preserve the existing owner RLS and unique active-session invariant.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='15s';
ALTER TABLE treasury.gold_arena ALTER COLUMN connection_id DROP NOT NULL;
ALTER TABLE treasury.gold_arena ADD CONSTRAINT gold_arena_native_or_broker
 CHECK ((connection_id IS NULL AND (state->>'walletType') IS NOT DISTINCT FROM 'native_virtual')
 OR (connection_id IS NOT NULL AND (state->>'walletType') IS DISTINCT FROM 'native_virtual'));
CREATE TABLE treasury.shared_market_quote (
 source text NOT NULL CHECK(source='oanda_practice'),
 symbol text NOT NULL CHECK(symbol='XAUUSD'),
 observed_at timestamptz NOT NULL,
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 bid numeric NOT NULL CHECK(bid>0 AND bid<'Infinity'::numeric),
 ask numeric NOT NULL CHECK(ask>=bid AND ask<'Infinity'::numeric),
 PRIMARY KEY(source,symbol,observed_at),
 CHECK(observed_at<=received_at)
);
CREATE TABLE treasury.shared_market_candle (
 source text NOT NULL CHECK(source='oanda_practice'),
 symbol text NOT NULL CHECK(symbol='XAUUSD'),
 resolution text NOT NULL CHECK(resolution IN ('M1','M15','H1')),
 bar_at timestamptz NOT NULL,
 closed_at timestamptz NOT NULL,
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 open_price numeric NOT NULL CHECK(open_price>0 AND open_price<'Infinity'::numeric),
 high_price numeric NOT NULL CHECK(high_price<'Infinity'::numeric),
 low_price numeric NOT NULL CHECK(low_price>0),
 close_price numeric NOT NULL CHECK(close_price>0 AND close_price<'Infinity'::numeric),
 PRIMARY KEY(source,symbol,resolution,bar_at),
 CHECK(high_price>=greatest(open_price,close_price,low_price) AND low_price<=least(open_price,close_price)),
 CHECK(closed_at=bar_at+CASE resolution WHEN 'M1' THEN interval '1 minute' WHEN 'M15' THEN interval '15 minutes' ELSE interval '1 hour' END),
 CHECK(closed_at<=received_at)
);
ALTER TABLE treasury.shared_market_quote ENABLE ROW LEVEL SECURITY;
ALTER TABLE treasury.shared_market_candle ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON treasury.shared_market_quote,treasury.shared_market_candle FROM PUBLIC,anon,authenticated,treasury_app;
GRANT SELECT ON treasury.shared_market_quote,treasury.shared_market_candle TO treasury_app;
CREATE POLICY shared_quote_server_read ON treasury.shared_market_quote FOR SELECT TO treasury_app USING (true);
CREATE POLICY shared_candle_server_read ON treasury.shared_market_candle FOR SELECT TO treasury_app USING (true);
-- An infrastructure ingestion role must be provisioned separately. Never grant
-- the browser or a Treasury member the right to write shared market evidence.
COMMIT;
