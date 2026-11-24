CREATE TABLE IF NOT EXISTS treasury.treasury_mt5_device (
 id uuid PRIMARY KEY,
 author_subject text NOT NULL,
 pairing_digest text UNIQUE,
 pairing_expires_at timestamptz NOT NULL,
 credential_digest text UNIQUE,
 paired_at timestamptz,
 revoked_at timestamptz,
 last_seen_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE treasury.treasury_mt5_connection ADD COLUMN IF NOT EXISTS device_id uuid REFERENCES treasury.treasury_mt5_device(id);
ALTER TABLE treasury.treasury_mt5_connection ADD COLUMN IF NOT EXISTS wallet_snapshot jsonb;
ALTER TABLE treasury.treasury_mt5_connection ADD COLUMN IF NOT EXISTS wallet_observed_at timestamptz;
REVOKE ALL ON treasury.treasury_mt5_device FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON treasury.treasury_mt5_device TO treasury_app;
