# Treasury Mobile — phase 1

Installable PWA entry point: /mobile.html, standalone manifest, 192/512 icons and explicit installation guidance. Android installation uses the browser prompt where available; iOS uses Safari Add to Home Screen. The workspace is still authenticated by Suez Identity; the app does not create a second identity or bypass membership checks.

Offline scope: hypothetical XAU/USD risk sizing (USD per virtual troy ounce; not broker lots), strict three-candle wick-gap check, public app shell. All calculations run on device and values are not written to application storage. Service worker caches only seven exact public static paths with credentials omitted. No private HTML, query strings, API, authentication requests, account data, model conversations or POST requests are intercepted. No real orders, background trading or autonomous phone-based model training.

Online scope: existing mobile-responsive Treasury dashboard, own account, shared strategy drafts, market charts, remote node AI and paper session control when the separately paired computer is online. New draft link requires a signed-in browser. On iOS, authentication inside an installed PWA may require a separate sign-in.

Next: validate installation and OIDC in physical iOS/Android browsers, redesign main dashboard around touch-first routes (Market, Strategies, Performance, AI, Account), improve charts with touch and safe-area tests. Add user-consented local private scratchpad only after per-account encryption, explicit lock/logout and device persistence tests. Local model inference is a separate optional experiment using a supported browser/native runtime and device capability check; no promise of background availability. MT5 mobile is a separate official app, not a Python bridge host. Keep the existing Windows Treasury Connect or dedicated authorized node for feed and execution research.

Deployment: phase 1 and multi-account security changes staged on development/multi-account-audit. Do not claim native store release or physical-device verification. Database migration remains pending controlled validation.
