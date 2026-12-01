-- Central research queue. App role can submit/read only own active draft messages; privileged worker responds.
CREATE TABLE IF NOT EXISTS treasury.strategy_conversation (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 draft_id uuid NOT NULL REFERENCES treasury.strategy_draft(id),
 source_revision integer NOT NULL CHECK(source_revision>0),
 author_subject text NOT NULL,
 request text CHECK(request IS NULL OR length(trim(request)) BETWEEN 1 AND 4000),
 reply text CHECK(reply IS NULL OR length(trim(reply)) BETWEEN 1 AND 12000),
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','processing','answered','failed')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 lease_token uuid,
 lease_until timestamptz,
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),
 evidence jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(evidence)='object'),
 FOREIGN KEY(draft_id,source_revision) REFERENCES treasury.strategy_draft_revision(draft_id,revision),
 CHECK(request IS NOT NULL OR (state='answered' AND reply IS NOT NULL)),
 CHECK(state<>'answered' OR reply IS NOT NULL),
 CHECK((state='processing')=(lease_token IS NOT NULL AND lease_until IS NOT NULL)),
 CHECK((lease_token IS NULL)=(lease_until IS NULL))
);
CREATE INDEX IF NOT EXISTS strategy_conversation_owner_idx ON treasury.strategy_conversation(author_subject,draft_id,created_at,id);
CREATE INDEX IF NOT EXISTS strategy_conversation_queue_idx ON treasury.strategy_conversation(state,created_at);
ALTER TABLE treasury.strategy_conversation ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON treasury.strategy_conversation FROM PUBLIC,anon,authenticated,treasury_app;
GRANT SELECT ON treasury.strategy_conversation TO treasury_app;
GRANT INSERT(id,draft_id,source_revision,author_subject,request) ON treasury.strategy_conversation TO treasury_app;
DROP POLICY IF EXISTS strategy_conversation_read_own ON treasury.strategy_conversation;
CREATE POLICY strategy_conversation_read_own ON treasury.strategy_conversation FOR SELECT TO treasury_app USING (author_subject=NULLIF(current_setting('treasury.lab_subject',true),'') AND EXISTS(SELECT 1 FROM treasury.strategy_draft d WHERE d.id=draft_id AND d.created_by=author_subject AND d.archived_at IS NULL));
DROP POLICY IF EXISTS strategy_conversation_insert_own ON treasury.strategy_conversation;
CREATE POLICY strategy_conversation_insert_own ON treasury.strategy_conversation FOR INSERT TO treasury_app WITH CHECK (author_subject=NULLIF(current_setting('treasury.lab_subject',true),'') AND request IS NOT NULL AND state='queued' AND EXISTS(SELECT 1 FROM treasury.strategy_draft d WHERE d.id=draft_id AND d.created_by=author_subject AND d.current_revision=source_revision AND d.archived_at IS NULL));
