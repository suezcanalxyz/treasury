-- Private, temporary research connections. No broker/strategy mutation.
CREATE TABLE IF NOT EXISTS treasury.local_research_node (
 subject text PRIMARY KEY, generation uuid NOT NULL DEFAULT gen_random_uuid(),
 token_digest text NOT NULL UNIQUE CHECK(token_digest ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz NOT NULL, last_seen_at timestamptz,
 model text, revoked_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS treasury.local_research_job (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), subject text NOT NULL,
 generation uuid NOT NULL, question text NOT NULL CHECK(length(question) BETWEEN 1 AND 2000),
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','completed','failed','cancelled')),
 result text CHECK(length(result)<=16000), created_at timestamptz NOT NULL DEFAULT now(),
 started_at timestamptz, finished_at timestamptz, lease_until timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS local_research_job_one_active ON treasury.local_research_job(subject) WHERE status IN ('queued','running');
CREATE INDEX IF NOT EXISTS local_research_job_subject_date ON treasury.local_research_job(subject,created_at DESC);
ALTER TABLE treasury.local_research_node ENABLE ROW LEVEL SECURITY;
ALTER TABLE treasury.local_research_job ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON treasury.local_research_node,treasury.local_research_job FROM PUBLIC,anon,authenticated,treasury_app;
GRANT SELECT,INSERT,UPDATE ON treasury.local_research_node,treasury.local_research_job TO treasury_app;
DROP POLICY IF EXISTS local_node_owner ON treasury.local_research_node;
CREATE POLICY local_node_owner ON treasury.local_research_node TO treasury_app USING(subject=NULLIF(current_setting('treasury.lab_subject',true),'')) WITH CHECK(subject=NULLIF(current_setting('treasury.lab_subject',true),''));
DROP POLICY IF EXISTS local_node_token ON treasury.local_research_node;
CREATE POLICY local_node_token ON treasury.local_research_node FOR SELECT TO treasury_app USING(token_digest=NULLIF(current_setting('treasury.local_node_digest',true),''));
DROP POLICY IF EXISTS local_job_owner ON treasury.local_research_job;
CREATE POLICY local_job_owner ON treasury.local_research_job TO treasury_app USING(subject=NULLIF(current_setting('treasury.lab_subject',true),'')) WITH CHECK(subject=NULLIF(current_setting('treasury.lab_subject',true),''));
