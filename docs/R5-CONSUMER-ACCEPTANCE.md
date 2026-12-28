# R5 consumer review candidate — private, pending promotion

Base public main fda2c6b425c616fca277e2ed6ad03217d3cbc377. The design reduces initial screen complexity and makes the separate Blend supply route discoverable.

First interaction: one payment amount, exact three allocations, editable savings/cash-out percentages, one primary "Set up my split" action, optional offline demo and on-chain proof. The whole first interaction fits 390×844 without horizontal scrolling; desktop narrow centered finance layout. Wallet and Blend are visibly choices; Blend is explicitly a separate deposit *after* worker wallet payment using the existing verified TestnetV2 supply/withdraw path, not direct automatic Blend saving. No loss of working existing controls. A connected worker and correct savings address are still necessary. No passive transfer intercept, no actual off-ramp, no claim of yield. No integrated PayVault deployment.

Live controls reveal after primary action. Worker rule, reusable link, payer and separate Blend operations use progressive disclosures. Incoming payment links show only the payer flow, no calculator or worker controls; exact worker/amount are bound by existing logic. Wallet detection, testnet/asset requirements, preflight, fee, unsigned XDR, signing/submission/receipt, pending custody and advanced passkey remain available where relevant. The JavaScript transaction source and contract are unchanged from fda2c6b. Only presentation/markup/CSS and local evidence page added; no automatic network action.

TLS evidence is the separately validated synthetic invoice proof page from the TLS lane at web/dist/tls-evidence/; static proof artifacts and reproducible tamper rejection, not a live verifier, real employer receipt, or integration.

New actual local browser results:
- 32/32 payer/request and consumer first-interaction checks including real Blend selector/working supply+withdraw controls, no-wallet fail-closed and mobile CTA within fold; zero external/non-GET requests or JS errors. docs/r5-consumer-browser-receipt.json.
- 22/22 inherited checks including pending receipt/cross-lane custody, exact simulator conservation and guards; layout expectation updated to progressive disclosure, no external/JS error. docs/r5-regression-receipt.json.
- 18/18 documented Python localhost actual first-use, no extension and passkey localhost/wrong-host route, no real RPC. The carried harness historical baseline manifest label is not a count of this candidate. docs/r5-firstuse-receipt.json.
- 33/33 SDK tests, TypeScript and Vite build; bundle size warning unchanged.
Screenshots in acceptance/WORKER-INITIAL.png, WORKER-MOBILE.png, PAYER-INITIAL.png, PAYER-MOBILE.png, WORKER-LINK.png.

Actual signed payment proof remains older R4 two-payment receipt, not new R5 browser extension signature or direct Blend integration. No new transactions were sent. Independent fresh browser review: 34/34 checks, 142/142 candidate and 125/125 original release files matched. [Independent receipt](r5-independent-browser-receipt.json). These checks are not wallet-extension signing or direct Blend integration.
