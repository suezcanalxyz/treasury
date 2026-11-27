CREATE TABLE IF NOT EXISTS treasury.account_appearance (
 subject text PRIMARY KEY CHECK(length(subject) BETWEEN 1 AND 200),
 avatar bytea CHECK(octet_length(avatar) BETWEEN 4 AND 131072),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE treasury.account_appearance ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON treasury.account_appearance FROM PUBLIC,anon,authenticated,treasury_app;
GRANT SELECT,INSERT,UPDATE ON treasury.account_appearance TO treasury_app;
DROP POLICY IF EXISTS appearance_owner ON treasury.account_appearance;
CREATE POLICY appearance_owner ON treasury.account_appearance TO treasury_app USING(subject=NULLIF(current_setting('treasury.lab_subject',true),'')) WITH CHECK(subject=NULLIF(current_setting('treasury.lab_subject',true),''));
