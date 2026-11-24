CREATE TABLE IF NOT EXISTS treasury.treasury_strategy_revision (
  strategy_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  title text NOT NULL,
  thesis text NOT NULL,
  entry_rules text NOT NULL,
  exit_rules text NOT NULL,
  tuning_notes text NOT NULL,
  source_script text NOT NULL,
  settings jsonb NOT NULL,
  author_subject text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (strategy_id, revision)
);

CREATE TABLE IF NOT EXISTS treasury.treasury_demo (
  id uuid PRIMARY KEY,
  strategy_id uuid NOT NULL,
  revision integer NOT NULL,
  capital_usd numeric(14,2) NOT NULL CHECK (capital_usd > 0),
  author_subject text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  stopped_at timestamptz,
  FOREIGN KEY (strategy_id, revision) REFERENCES treasury.treasury_strategy_revision
);
CREATE UNIQUE INDEX IF NOT EXISTS treasury_one_demo
  ON treasury.treasury_demo ((true)) WHERE stopped_at IS NULL;

CREATE TABLE IF NOT EXISTS treasury.treasury_gold_quote (
  singleton boolean PRIMARY KEY CHECK (singleton),
  symbol text NOT NULL,
  bid numeric NOT NULL CHECK (bid > 0),
  ask numeric NOT NULL CHECK (ask >= bid),
  tick_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE treasury.treasury_demo ADD COLUMN IF NOT EXISTS paper_state jsonb;

CREATE TABLE IF NOT EXISTS treasury.treasury_gold_quote_history (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 symbol text NOT NULL CHECK (length(symbol) BETWEEN 1 AND 32),
 bid numeric NOT NULL CHECK (bid > 0),
 ask numeric NOT NULL CHECK (ask >= bid),
 tick_at timestamptz NOT NULL,
 received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS treasury_gold_history_recent_idx ON treasury.treasury_gold_quote_history(tick_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS treasury_gold_history_symbol_tick_idx ON treasury.treasury_gold_quote_history(symbol,tick_at);
REVOKE ALL ON treasury.treasury_gold_quote_history FROM PUBLIC, anon, authenticated;


-- Private user-authored research journal (Suez Identity shared database).
CREATE TABLE IF NOT EXISTS treasury.treasury_research_note (
  id uuid PRIMARY KEY,
  author_subject text NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  category text NOT NULL CHECK (category IN ('observation','dataset','signal','research')),
  content text NOT NULL CHECK (char_length(content) BETWEEN 1 AND 12000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS treasury_research_note_author_recent
  ON treasury.treasury_research_note (author_subject,created_at DESC);
REVOKE ALL ON treasury.treasury_research_note FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON treasury.treasury_research_note TO treasury_app;
-- Quote history added in previous release; treasury_app must be allowed to read and ingest it.
GRANT SELECT,INSERT ON treasury.treasury_gold_quote_history TO treasury_app;
GRANT USAGE ON SEQUENCE treasury.treasury_gold_quote_history_id_seq TO treasury_app;


-- Strategy workspace annotations / private screenshot archive.
CREATE TABLE IF NOT EXISTS treasury.treasury_chart_annotation (
 id uuid PRIMARY KEY,
 author_subject text NOT NULL,
 strategy_id uuid NOT NULL,
 revision integer NOT NULL,
 tick_at timestamptz NOT NULL,
 price numeric NOT NULL CHECK(price>0),
 kind text NOT NULL CHECK(kind IN ('observation','entry','exit','risk')),
 note text NOT NULL CHECK(length(note) BETWEEN 1 AND 2000),
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(strategy_id,revision) REFERENCES treasury.treasury_strategy_revision(strategy_id,revision)
);
CREATE INDEX IF NOT EXISTS treasury_annotation_strategy_idx ON treasury.treasury_chart_annotation(strategy_id,created_at DESC);
REVOKE ALL ON treasury.treasury_chart_annotation FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON treasury.treasury_chart_annotation TO treasury_app;
CREATE TABLE IF NOT EXISTS treasury.treasury_strategy_evidence (
 id uuid PRIMARY KEY,
 author_subject text NOT NULL,
 strategy_id uuid NOT NULL,
 revision integer NOT NULL,
 filename text NOT NULL,
 mime_type text NOT NULL CHECK(mime_type IN ('image/png','image/jpeg')),
 image_data bytea NOT NULL CHECK(octet_length(image_data) BETWEEN 32 AND 2097152),
 prompt text NOT NULL CHECK(length(prompt) BETWEEN 1 AND 5000),
 analysis_prompt text,
 analysis_status text NOT NULL DEFAULT 'awaiting_review' CHECK(analysis_status IN ('awaiting_review','processed','unsupported')),
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(strategy_id,revision) REFERENCES treasury.treasury_strategy_revision(strategy_id,revision)
);
CREATE INDEX IF NOT EXISTS treasury_evidence_strategy_idx ON treasury.treasury_strategy_evidence(strategy_id,created_at DESC);
REVOKE ALL ON treasury.treasury_strategy_evidence FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON treasury.treasury_strategy_evidence TO treasury_app;
ALTER TABLE treasury.treasury_demo ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'single';
ALTER TABLE treasury.treasury_demo ADD COLUMN IF NOT EXISTS selection_reason text;
ALTER TABLE treasury.treasury_demo ADD COLUMN IF NOT EXISTS selected_at timestamptz;
ALTER TABLE treasury.treasury_demo ADD COLUMN IF NOT EXISTS pool_ids jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE treasury.treasury_demo ADD COLUMN IF NOT EXISTS max_legs integer NOT NULL DEFAULT 3;
ALTER TABLE treasury.treasury_demo DROP CONSTRAINT IF EXISTS treasury_demo_mode_check;
ALTER TABLE treasury.treasury_demo ADD CONSTRAINT treasury_demo_mode_check CHECK(mode IN ('single','manual','auto'));
CREATE TABLE IF NOT EXISTS treasury.treasury_demo_leg (
 id uuid PRIMARY KEY,
 demo_id uuid NOT NULL REFERENCES treasury.treasury_demo(id) ON DELETE CASCADE,
 strategy_id uuid NOT NULL,
 revision integer NOT NULL,
 allocated_usd numeric(14,2) NOT NULL CHECK(allocated_usd>0),
 paper_state jsonb,
 selected_reason text,
 created_at timestamptz NOT NULL DEFAULT now(),
 slot_number smallint,
 active boolean NOT NULL DEFAULT true,
 selected_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(demo_id,strategy_id,revision),
 FOREIGN KEY(strategy_id,revision) REFERENCES treasury.treasury_strategy_revision(strategy_id,revision)
);
CREATE UNIQUE INDEX IF NOT EXISTS treasury_demo_leg_slot_unique ON treasury.treasury_demo_leg(demo_id,slot_number) WHERE slot_number IS NOT NULL;
CREATE INDEX IF NOT EXISTS treasury_demo_leg_active ON treasury.treasury_demo_leg(demo_id);
REVOKE ALL ON treasury.treasury_demo_leg FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON treasury.treasury_demo_leg TO treasury_app;
CREATE TABLE IF NOT EXISTS treasury.treasury_demo_rotation (
 id uuid PRIMARY KEY,
 demo_id uuid NOT NULL REFERENCES treasury.treasury_demo(id) ON DELETE CASCADE,
 slot_number smallint NOT NULL,
 previous_strategy_id uuid,
 previous_revision integer,
 strategy_id uuid NOT NULL,
 revision integer NOT NULL,
 reason text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS treasury_demo_rotation_recent ON treasury.treasury_demo_rotation(demo_id,created_at DESC);
REVOKE ALL ON treasury.treasury_demo_rotation FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON treasury.treasury_demo_rotation TO treasury_app;


-- Persistent strategy attribution, unified analysis records and MT5 verification boundary.
CREATE TABLE IF NOT EXISTS treasury.treasury_user_profile (
  author_subject text PRIMARY KEY,
  nickname text NOT NULL CHECK(nickname ~ '^[a-zA-Z0-9_][a-zA-Z0-9_-]{2,31}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS treasury_user_profile_nickname_ci ON treasury.treasury_user_profile(lower(nickname));
ALTER TABLE treasury.treasury_strategy_revision ADD COLUMN IF NOT EXISTS author_nickname text;
CREATE TABLE IF NOT EXISTS treasury.treasury_analysis_record (
  id uuid PRIMARY KEY,
  author_subject text NOT NULL,
  strategy_id uuid NOT NULL,
  revision integer NOT NULL,
  source_kind text NOT NULL CHECK(source_kind IN('market_quote','chart_annotation','screenshot','prompt','simulation')),
  source_id text NOT NULL,
  source_at timestamptz NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  analysis jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL CHECK(status IN('observed','awaiting_review','validated_fixture')),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(strategy_id,revision) REFERENCES treasury.treasury_strategy_revision(strategy_id,revision),
  UNIQUE(strategy_id,revision,source_kind,source_id)
);
CREATE INDEX IF NOT EXISTS treasury_analysis_record_recent ON treasury.treasury_analysis_record(strategy_id,created_at DESC);
CREATE INDEX IF NOT EXISTS treasury_analysis_record_kind ON treasury.treasury_analysis_record(source_kind,source_at DESC);
CREATE TABLE IF NOT EXISTS treasury.treasury_mt5_connection (
  id uuid PRIMARY KEY,
  author_subject text NOT NULL,
  broker_server text NOT NULL CHECK(char_length(broker_server) BETWEEN 3 AND 128),
  account_login text NOT NULL CHECK(account_login ~ '^[0-9]{4,20}$'),
  environment text NOT NULL CHECK(environment IN('demo','live')),
  status text NOT NULL DEFAULT 'awaiting_bridge' CHECK(status IN('awaiting_bridge','verified_readonly','revoked')),
  challenge_nonce uuid NOT NULL,
  challenge_expires_at timestamptz NOT NULL,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(author_subject,broker_server,account_login)
);
CREATE INDEX IF NOT EXISTS treasury_mt5_connection_owner ON treasury.treasury_mt5_connection(author_subject,status);
ALTER TABLE treasury.treasury_demo ADD COLUMN IF NOT EXISTS market_source text NOT NULL DEFAULT 'live_quote';
DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='treasury_demo_market_source_ck' AND conrelid='treasury.treasury_demo'::regclass)
  THEN ALTER TABLE treasury.treasury_demo ADD CONSTRAINT treasury_demo_market_source_ck CHECK(market_source IN('live_quote','synthetic_fixture'));
  END IF;
END $$;
REVOKE ALL ON treasury.treasury_user_profile,treasury.treasury_analysis_record,treasury.treasury_mt5_connection FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON treasury.treasury_user_profile TO treasury_app;
GRANT SELECT,INSERT ON treasury.treasury_analysis_record TO treasury_app;
GRANT SELECT,INSERT,UPDATE ON treasury.treasury_mt5_connection TO treasury_app;


-- Broker feed health, historical recovery and indexed one-minute OHLC observations.
CREATE TABLE IF NOT EXISTS treasury.treasury_feed_health (
 source_id text PRIMARY KEY CHECK(length(source_id) BETWEEN 3 AND 80),
 source_kind text NOT NULL DEFAULT 'mt5' CHECK(source_kind IN ('mt5','other')),
 symbol text NOT NULL,
 broker_server text,
 account_login text,
 environment text CHECK(environment IN ('demo','live') OR environment IS NULL),
 worker_version text,
 state text NOT NULL CHECK(state IN ('connected','disconnected','stale','error')),
 last_tick_at timestamptz,
 last_heartbeat_at timestamptz NOT NULL DEFAULT now(),
 last_error text,
 last_error_at timestamptz,
 accepted_ticks bigint NOT NULL DEFAULT 0,
 rejected_ticks bigint NOT NULL DEFAULT 0,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS treasury.treasury_feed_backfill_audit (
 id uuid PRIMARY KEY,
 source_id text NOT NULL,
 symbol text NOT NULL,
 observations integer NOT NULL CHECK(observations BETWEEN 1 AND 500),
 oldest_at timestamptz NOT NULL,
 newest_at timestamptz NOT NULL,
 ingested_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS treasury.treasury_gold_candle_1m (
 symbol text NOT NULL,
 bucket timestamptz NOT NULL,
 open_mid numeric NOT NULL,
 high_mid numeric NOT NULL,
 low_mid numeric NOT NULL,
 close_mid numeric NOT NULL,
 first_tick_at timestamptz NOT NULL,
 last_tick_at timestamptz NOT NULL,
 last_bid numeric NOT NULL,
 last_ask numeric NOT NULL,
 PRIMARY KEY(symbol,bucket),
 CONSTRAINT treasury_gold_candle_mid_order CHECK(high_mid>=low_mid),
 CONSTRAINT treasury_gold_candle_tick_order CHECK(last_tick_at>=first_tick_at)
);
CREATE INDEX IF NOT EXISTS treasury_gold_candle_recent_idx ON treasury.treasury_gold_candle_1m(bucket DESC);
REVOKE ALL ON treasury.treasury_feed_health,treasury.treasury_feed_backfill_audit,
 treasury.treasury_gold_candle_1m FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON treasury.treasury_feed_health TO treasury_app;
GRANT SELECT,INSERT ON treasury.treasury_feed_backfill_audit TO treasury_app;
GRANT SELECT,INSERT,UPDATE ON treasury.treasury_gold_candle_1m TO treasury_app;


-- Indicative public Gold API historical samples. They are not broker bid/ask
-- and must never be referenced by the paper engine or MT5 executor.
CREATE TABLE IF NOT EXISTS treasury.treasury_gold_reference_history (
 source text NOT NULL CHECK(source IN('gold-api.com')),
 observed_at timestamptz NOT NULL,
 price_usd numeric NOT NULL CHECK(price_usd>0),
 ingested_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(source,observed_at)
);
CREATE INDEX IF NOT EXISTS treasury_gold_reference_recent ON treasury.treasury_gold_reference_history(observed_at DESC);
REVOKE ALL ON treasury.treasury_gold_reference_history FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON treasury.treasury_gold_reference_history TO treasury_app;

-- Additive account telemetry; existing read-only workers remain compatible.
ALTER TABLE treasury.treasury_feed_health ADD COLUMN IF NOT EXISTS wallet_snapshot jsonb;
ALTER TABLE treasury.treasury_feed_health ADD COLUMN IF NOT EXISTS wallet_observed_at timestamptz;
