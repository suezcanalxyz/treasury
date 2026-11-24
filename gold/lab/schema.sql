CREATE TABLE IF NOT EXISTS treasury.gold_lab_record (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 author_subject text NOT NULL,
 kind text NOT NULL CHECK (kind IN ('draft','run','dataset','macro_event','headline','note')),
 title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
 payload jsonb NOT NULL CHECK (jsonb_typeof(payload)='object'),
 content_sha256 text NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
 shared boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(author_subject,kind,content_sha256)
);
CREATE INDEX IF NOT EXISTS gold_lab_record_owner_created_idx ON treasury.gold_lab_record(author_subject,created_at DESC);
CREATE INDEX IF NOT EXISTS gold_lab_record_shared_created_idx ON treasury.gold_lab_record(created_at DESC) WHERE shared;
ALTER TABLE treasury.gold_lab_record ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE treasury.gold_lab_record FROM PUBLIC, anon, authenticated;
COMMENT ON TABLE treasury.gold_lab_record IS 'Research-only immutable records; private by default, server checks verified Suez subject. No order execution.';