-- Apply only after staging verification. No existing tables are modified.
BEGIN;
CREATE TABLE IF NOT EXISTS treasury.strategy_draft (
 id uuid PRIMARY KEY,
 created_by text NOT NULL CHECK(length(created_by) BETWEEN 1 AND 200),
 current_revision integer NOT NULL DEFAULT 0 CHECK(current_revision >= 0),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS treasury.strategy_draft_revision (
 draft_id uuid NOT NULL REFERENCES treasury.strategy_draft(id),
 revision integer NOT NULL CHECK(revision > 0),
 author_subject text NOT NULL CHECK(length(author_subject) BETWEEN 1 AND 200),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(draft_id,revision)
);
CREATE TABLE IF NOT EXISTS treasury.strategy_draft_evidence (
 id uuid PRIMARY KEY,
 draft_id uuid NOT NULL,
 revision integer NOT NULL,
 author_subject text NOT NULL CHECK(length(author_subject) BETWEEN 1 AND 200),
 filename text NOT NULL CHECK(length(filename) BETWEEN 1 AND 255),
 mime_type text NOT NULL CHECK(mime_type IN ('image/png','image/jpeg')),
 image_data bytea NOT NULL CHECK(octet_length(image_data) BETWEEN 32 AND 2097152),
 note text NOT NULL DEFAULT '' CHECK(length(note)<=4000),
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(draft_id,revision) REFERENCES treasury.strategy_draft_revision(draft_id,revision)
);
CREATE INDEX IF NOT EXISTS strategy_draft_updated_idx ON treasury.strategy_draft(updated_at DESC,id);
CREATE INDEX IF NOT EXISTS strategy_draft_evidence_revision_idx ON treasury.strategy_draft_evidence(draft_id,revision);
REVOKE ALL ON treasury.strategy_draft,treasury.strategy_draft_revision,treasury.strategy_draft_evidence FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON treasury.strategy_draft,treasury.strategy_draft_revision,treasury.strategy_draft_evidence TO treasury_app;
GRANT UPDATE(current_revision,updated_at) ON treasury.strategy_draft TO treasury_app;
COMMIT;
