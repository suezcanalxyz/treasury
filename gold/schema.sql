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
 image_data bytea NOT NULL CHECK(octet_length(image_data) BETWEEN 32 AND 1048576),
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
