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
