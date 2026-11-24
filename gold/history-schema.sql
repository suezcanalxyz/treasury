CREATE TABLE IF NOT EXISTS treasury.account_candle_archive (
 connection_id uuid NOT NULL REFERENCES treasury.treasury_mt5_connection(id),
 resolution text NOT NULL CHECK(resolution IN ('M1','M15','H1')),
 bar_at timestamptz NOT NULL, open_price numeric NOT NULL CHECK(open_price>0),
 high_price numeric NOT NULL, low_price numeric NOT NULL CHECK(low_price>0), close_price numeric NOT NULL CHECK(close_price>0),
 received_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(connection_id,resolution,bar_at),
 CHECK(high_price>=greatest(open_price,close_price,low_price) AND low_price<=least(open_price,close_price))
);
REVOKE ALL ON treasury.account_candle_archive FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON treasury.account_candle_archive TO treasury_app;
