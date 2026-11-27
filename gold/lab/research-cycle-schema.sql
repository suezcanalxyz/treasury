-- Additive private Treasury workspace processing state. No broker/account data.
CREATE TABLE IF NOT EXISTS treasury.research_cycle_handoff (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 revision bigint NOT NULL DEFAULT 0,
 lease_token uuid, lease_until timestamptz,
 active_slot timestamptz, last_completed_slot timestamptz,
 past jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(past)='array'),
 next_steps jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(next_steps)='array'),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((lease_token IS NULL)=(lease_until IS NULL))
);
INSERT INTO treasury.research_cycle_handoff(singleton,next_steps) VALUES(true,'["Audit new human inputs, develop bounded revisions, validate before paper approval"]') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS treasury.research_processing (
 source_kind text NOT NULL CHECK(source_kind IN ('observation','draft')),
 source_id uuid NOT NULL,
 source_revision int NOT NULL CHECK(source_revision>=1),
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','processing','needs_input','developed','pending_review','failed','archived')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 strategy_id text, strategy_revision int,
 summary text NOT NULL DEFAULT '' CHECK(length(summary)<=4000),
 evidence jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(evidence)='object'),
 PRIMARY KEY(source_kind,source_id,source_revision),
 CHECK((strategy_id IS NULL)=(strategy_revision IS NULL)),
 FOREIGN KEY(strategy_id,strategy_revision) REFERENCES treasury.strategy_library_revision(strategy_id,revision)
);
ALTER TABLE treasury.research_cycle_handoff ENABLE ROW LEVEL SECURITY;
ALTER TABLE treasury.research_processing ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON treasury.research_cycle_handoff,treasury.research_processing FROM PUBLIC,anon,authenticated,treasury_app;
GRANT SELECT ON treasury.research_processing TO treasury_app;
DROP POLICY IF EXISTS research_processing_team_read ON treasury.research_processing;
CREATE POLICY research_processing_team_read ON treasury.research_processing FOR SELECT TO treasury_app USING (NULLIF(current_setting('treasury.lab_subject',true),'') IS NOT NULL);
INSERT INTO treasury.research_processing(source_kind,source_id,source_revision,created_at)
SELECT 'observation',id,1,created_at FROM treasury.strategy_observation WHERE archived_at IS NULL
ON CONFLICT DO NOTHING;
INSERT INTO treasury.research_processing(source_kind,source_id,source_revision,created_at)
SELECT 'draft',d.id,d.current_revision,r.created_at FROM treasury.strategy_draft d JOIN treasury.strategy_draft_revision r ON r.draft_id=d.id AND r.revision=d.current_revision WHERE d.archived_at IS NULL
ON CONFLICT DO NOTHING;
