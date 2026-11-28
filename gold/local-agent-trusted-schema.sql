-- Additive migration. Existing temporary and 90-day connections retain their expiry.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';
ALTER TABLE treasury.local_research_node ADD COLUMN IF NOT EXISTS trust_requested boolean NOT NULL DEFAULT false;
ALTER TABLE treasury.local_research_node ADD COLUMN IF NOT EXISTS trusted_at timestamptz;
ALTER TABLE treasury.local_research_node ADD COLUMN IF NOT EXISTS session_digest text;
ALTER TABLE treasury.local_research_node ADD COLUMN IF NOT EXISTS session_expires_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS local_research_node_session_digest ON treasury.local_research_node(session_digest) WHERE session_digest IS NOT NULL;
DROP POLICY IF EXISTS local_node_session ON treasury.local_research_node;
CREATE POLICY local_node_session ON treasury.local_research_node FOR SELECT TO treasury_app USING(
 trusted_at IS NOT NULL AND revoked_at IS NULL AND session_expires_at>now()
 AND session_digest=NULLIF(current_setting('treasury.local_node_digest',true),'')
);
COMMIT;
