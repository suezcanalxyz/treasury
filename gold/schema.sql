CREATE TABLE IF NOT EXISTS treasury_strategy_revision (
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

CREATE TABLE IF NOT EXISTS treasury_demo (
  id uuid PRIMARY KEY,
  strategy_id uuid NOT NULL,
  revision integer NOT NULL,
  capital_usd numeric(14,2) NOT NULL CHECK (capital_usd > 0),
  author_subject text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  stopped_at timestamptz,
  FOREIGN KEY (strategy_id, revision) REFERENCES treasury_strategy_revision
);
CREATE UNIQUE INDEX IF NOT EXISTS treasury_one_demo
  ON treasury_demo ((true)) WHERE stopped_at IS NULL;

CREATE TABLE IF NOT EXISTS treasury_gold_quote (
  singleton boolean PRIMARY KEY CHECK (singleton),
  symbol text NOT NULL,
  bid numeric NOT NULL CHECK (bid > 0),
  ask numeric NOT NULL CHECK (ask >= bid),
  tick_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE treasury_demo ADD COLUMN IF NOT EXISTS paper_state jsonb;
