-- Historical jobs remain readable; only new hourly jobs get an evidence fingerprint.
ALTER TABLE treasury.local_research_job ADD COLUMN IF NOT EXISTS evidence_key text
 CHECK(evidence_key IS NULL OR evidence_key ~ '^[a-f0-9]{64}$');
