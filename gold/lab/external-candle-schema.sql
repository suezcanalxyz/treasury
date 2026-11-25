-- Isolated auxiliary broker OHLC. Never mix into XAUUSD price archive.
CREATE TABLE IF NOT EXISTS treasury.account_external_candle (
 connection_id uuid NOT NULL REFERENCES treasury.treasury_mt5_connection(id),
 symbol text NOT NULL CHECK(symbol='XAGUSD'),
 resolution text NOT NULL CHECK(resolution='M15'),
 bar_at timestamptz NOT NULL,
 open_price numeric NOT NULL CHECK(open_price>0),high_price numeric NOT NULL,
 low_price numeric NOT NULL CHECK(low_price>0),close_price numeric NOT NULL CHECK(close_price>0),
 received_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(connection_id,symbol,resolution,bar_at),
 CHECK(high_price>=greatest(open_price,close_price,low_price) AND low_price<=least(open_price,close_price))
);
REVOKE ALL ON treasury.account_external_candle FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON treasury.account_external_candle TO treasury_app;
ALTER TABLE treasury.account_external_candle ENABLE ROW LEVEL SECURITY;
CREATE POLICY external_candle_scoped ON treasury.account_external_candle FOR ALL TO treasury_app
 USING(connection_id::text=nullif(current_setting('treasury.external_connection',true),''))
 WITH CHECK(connection_id::text=nullif(current_setting('treasury.external_connection',true),''));
