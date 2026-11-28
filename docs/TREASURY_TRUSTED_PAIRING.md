# Permanent local AI pairing (launcher 0.7.12 / agent 0.11)

- Existing 2-hour temporary and 90-day remembered pairings are not silently extended.
- The current browser sends protocol 2 only after an explicit "Trust this PC until revoked" selection. Cached older browsers continue to issue legacy credentials.
- A 10-minute bootstrap code is redeemed once; Windows generates a separate 256-bit credential and stores it using current-user DPAPI before exchange. The server stores its digest, not the credential. A lost exchange reply can be recovered using the saved credential.
- A trusted credential can only request a 30-minute session. The agent renews it every 15 minutes; sessions are held in memory, rotated on renewal, and revoked on pause or disconnect. All requests check workspace membership and revocation.
- New browser pairing replaces the prior AI device for that account. No MT5 credential, market archive, browser session, or trading permission changes.
- Deployment order: apply gold/local-agent-trusted-schema.sql (additive; legacy backend remains compatible), verify RLS and CI, deploy backend, then publish/update the verified Windows launcher.
- Rollback: preserve the additive schema. A pre-0.7.12 backend cannot use newly trusted credentials (fails closed). Roll forward to the compatible backend to recover these devices. Do not downgrade the agent or reissue legacy codes unless absolutely necessary. An expired or missing legacy credential requires one final explicit trusted pairing.
- Tests: npm test; scripts/test-treasury-trusted-pairing.ps1; native launcher and Setup Center SelfTest.
