# Design acceptance — 2026-12-28 (candidate)
Base: AutoSplit R3 (ebe4f99e60acdc4cf2c2498531b7c0c604700f74). This revision changes presentation only. The Stellar contract, transaction SDK, wallet, custody, Blend, passkey and main transaction logic remain unchanged.

## Product
The simulator begins with amount and savings/cash-out rule inputs, followed by a diagram of the three destinations. The separate ledger starts at zero and shows simulated receipts after a successful local demo. A compact display adapter trims only insignificant trailing zeroes; exact original seven-decimal values are maintained and available in accessible text, and all significant digits remain visible. The diagram and ledger animate only after the simulator's actual success. Live testnet is clearly separate, with staged wallet/rule/payment/savings actions, sticky desktop review, per-action mobile review navigation, and advanced contract information collapsed. Historical on-chain payment evidence is linked, not represented as newly executed.

## Verification
- strict TypeScript check, 27/27 SDK tests, Vite production build passed.
- 19/19 presentation browser checks against built assets, including exact allocation, compact full precision, duplicate-payment refusal, invalid rule, no-wallet 500 → 350/100/50, empty payer and worker, unconnected Blend, disabled non-host passkey, mobile no overflow and no uncaught page errors or attempted external/non-GET traffic.
- 22/22 existing browser regression scenarios passed on new presentation, including pending custody and no duplicate submit; only test fixture navigation adjusted to open the new advanced disclosure.
- 18/18 existing first-use scenarios passed on a loopback server, including passkey local-only and cross-tab state. Test fixture navigates to linked localhost passkey demo without pressing any live action.
- Actual 1440×900 and 390×844 first-view screenshots inspected. All three mobile allocation destinations are above 785px in 844px viewport; no horizontal scroll.

No transaction signing, wallet access, testnet payment, funding, passkey creation, publication or real money action occurred in this redesign. The prior live split, Blend and passkey receipts belong to earlier verified work; actual recipient acceptance and a hosted extension-wallet connection remain unverified. Visual quality is a separate acceptance criterion from functional test success.