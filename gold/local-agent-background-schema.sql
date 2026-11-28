-- Supports opt-in hourly briefings from the existing paired local research node.
ALTER TABLE treasury.local_research_node ADD COLUMN IF NOT EXISTS background_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE treasury.local_research_node ADD COLUMN IF NOT EXISTS background_capable boolean NOT NULL DEFAULT false;
ALTER TABLE treasury.local_research_job ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'chat' CHECK (kind IN ('chat','hourly'));
CREATE INDEX IF NOT EXISTS local_research_hourly_by_owner ON treasury.local_research_job(subject,created_at DESC) WHERE kind='hourly';
