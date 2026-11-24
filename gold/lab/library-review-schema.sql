CREATE TABLE IF NOT EXISTS treasury.strategy_library_revision (
 strategy_id text NOT NULL CHECK(strategy_id ~ '^[A-Z]+-[0-9]+$'),
 revision integer NOT NULL CHECK(revision>=2),
 author_subject text NOT NULL,
 definition jsonb NOT NULL CHECK(jsonb_typeof(definition)='object'),
 rationale text NOT NULL CHECK(length(rationale) BETWEEN 1 AND 4000),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(strategy_id,revision)
);
CREATE TABLE IF NOT EXISTS treasury.strategy_library_review (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 strategy_id text NOT NULL,revision integer NOT NULL CHECK(revision>=1),
 author_subject text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('note','approve_demo','request_changes')),
 content text NOT NULL CHECK(length(content) BETWEEN 1 AND 4000),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS strategy_library_review_idx ON treasury.strategy_library_review(strategy_id,revision,created_at);
CREATE UNIQUE INDEX IF NOT EXISTS strategy_library_decision_once ON treasury.strategy_library_review(strategy_id,revision) WHERE kind IN ('approve_demo','request_changes');
ALTER TABLE treasury.strategy_library_revision ENABLE ROW LEVEL SECURITY;
ALTER TABLE treasury.strategy_library_review ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON treasury.strategy_library_revision,treasury.strategy_library_review FROM PUBLIC,anon,authenticated,treasury_app;
GRANT SELECT,INSERT ON treasury.strategy_library_revision,treasury.strategy_library_review TO treasury_app;
CREATE POLICY library_revision_read ON treasury.strategy_library_revision FOR SELECT TO treasury_app USING (nullif(current_setting('treasury.lab_subject',true),'') IS NOT NULL);
CREATE POLICY library_review_read ON treasury.strategy_library_review FOR SELECT TO treasury_app USING (nullif(current_setting('treasury.lab_subject',true),'') IS NOT NULL);
CREATE POLICY library_revision_insert ON treasury.strategy_library_revision FOR INSERT TO treasury_app WITH CHECK (author_subject=nullif(current_setting('treasury.lab_subject',true),''));
CREATE POLICY library_review_insert ON treasury.strategy_library_review FOR INSERT TO treasury_app WITH CHECK (author_subject=nullif(current_setting('treasury.lab_subject',true),'') AND (kind='note' OR EXISTS (SELECT 1 FROM treasury.strategy_library_revision r WHERE r.strategy_id=strategy_library_review.strategy_id AND r.revision=strategy_library_review.revision AND r.author_subject<>strategy_library_review.author_subject)));
COMMENT ON TABLE treasury.strategy_library_revision IS 'Shared authorized Treasury workspace: immutable manually authored revisions. Demo approval only.';
COMMENT ON TABLE treasury.strategy_library_review IS 'Shared annotations and independent human review; no live or Auto permission.';
