# Treasury Gold

This Vercel application uses Suez Identity for private workspace access. The existing Node CLI in the repository root remains the Solana research engine. Vercel serves only the Gold workspace and its authentication handlers.

## Provisioning

1. In Suez Identity, register a confidential OAuth client named Treasury for Authorization Code with PKCE. Set the exact callback to `https://treasury.suezcanal.xyz/api/auth/callback`. Use `client_secret_basic` at the token endpoint.
2. Configure the Vercel production project with `TREASURY_OIDC_CLIENT_ID`, `TREASURY_OIDC_CLIENT_SECRET`, `TREASURY_SESSION_KEY` and `TREASURY_ADMIN_SUBJECT`. Generate the session key with `openssl rand -hex 32`. Set the subject to the Suez Identity user ID of the verified `republic@suezcanal.xyz` account. Keep all four values server-side.
3. Assign `treasury.suezcanal.xyz` to that project. Verify sign-in with the authorized account, rejection of a different Suez account, expiry and logout. Logout ends the Treasury session. It preserves the central Suez session for the other workspaces.

The initial permission check requires both the exact SSO subject and the verified admin email. Treasury keeps an encrypted host-only session and discards the provider tokens after callback validation. There is no MetaTrader credential entry or order execution in this increment.
