CREATE TABLE IF NOT EXISTS treasury.browser_session (
 token_digest text PRIMARY KEY CHECK(token_digest ~ '^[0-9a-f]{64}$'),
 subject text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 absolute_expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 CHECK(expires_at<=absolute_expires_at)
);
REVOKE ALL ON treasury.browser_session FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON treasury.browser_session TO treasury_app;
