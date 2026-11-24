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
-- Browser users never receive this role; the authenticated server sets the subject per transaction.
REVOKE ALL ON TABLE treasury.gold_lab_record FROM treasury_app;
GRANT SELECT, INSERT ON TABLE treasury.gold_lab_record TO treasury_app;
DROP POLICY IF EXISTS gold_lab_server_read ON treasury.gold_lab_record;
CREATE POLICY gold_lab_server_read ON treasury.gold_lab_record FOR SELECT TO treasury_app
 USING (nullif(current_setting('treasury.lab_subject',true),'') IS NOT NULL AND (author_subject=current_setting('treasury.lab_subject',true) OR shared));
DROP POLICY IF EXISTS gold_lab_server_insert ON treasury.gold_lab_record;
CREATE POLICY gold_lab_server_insert ON treasury.gold_lab_record FOR INSERT TO treasury_app
 WITH CHECK (author_subject=nullif(current_setting('treasury.lab_subject',true),'') AND coalesce(payload->>'validation','') NOT IN ('local_file_integrity_verified','internal_replay_verified') AND (NOT shared OR kind IN ('draft','dataset')));
