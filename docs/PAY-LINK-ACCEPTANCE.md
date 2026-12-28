# Reusable payer link — acceptance candidate

## Verified reusable payment proof (28 December 2026)

One worker saved a 70/20/10 rule on the existing reviewed testnet contract. Two actual independent payer transactions then used that same rule: 500 test USDC split into 350 / 100 / 50, and 250 into 175 / 50 / 25. Both transaction envelopes, ledger receipts and transfer identities were rechecked through Horizon and Soroban RPC. The worker did not sign either payment or update the rule. Read-only adverse simulations rejected a stale rule and insufficient payer balance; no additional transaction was sent.

- [First payment, ledger 6492012](https://stellar.expert/explorer/testnet/tx/0665bc3843a88d8306b9052797b9e962b03b386fda515abdb32cb75f4b70dedd)
- [Second payment, ledger 6492014](https://stellar.expert/explorer/testnet/tx/b55810413d5c1c24fe10b72688453af913bbb939da30fb6804775211059efd48)
- [Exact independent readback](r4-two-payments-proof.json) (public disposable test accounts only).

The actual signed payments used the production saved-rule/prepare/request parsing path in an isolated headless harness, not a hosted browser-extension wallet. The hosted UI was separately tested in a fresh no-extension browser: 28/28 checks passed, including desktop/mobile, six malicious-link rejections and no-wallet guards; no external or non-GET requests or JS errors. [Hosted acceptance receipt](r4-hosted-browser-receipt.json). This is not real browser-wallet signing. Savings in this test were transferred to a classic savings account, not directly supplied to Blend. No zkTLS, mainnet, real funds, live off-ramp or contest submission is demonstrated.

Base: public design revision 34fa442e56906037cae3e8e8e3a7efa27632e145. This release is publicly hosted and verified. No contest submission is claimed.

## Job
A freelancer saves a split rule on the verified Stellar testnet contract once, then shares a reusable payer request. A payer opens the link, verifies the public recipient independently, connects a funded testnet wallet, reads and simulates the actual currently saved rule, reviews the amount/destination/fee, signs and explicitly submits. The existing `pay_checked` call atomically transfers the amount to its rule destinations. Subsequent payments through AutoSplit reuse the saved rule without a new worker setup transaction. **Ordinary transfers to a classic wallet do not trigger this contract.** This is not passive receipt monitoring, an automatic off-ramp, privacy, zkTLS, or automatic Blend supply.

## First-use prerequisites
- [Official Varial wallet](https://varialwallet.com/) (formerly Freighter), set to Stellar testnet. [Official Soroban signing guide](https://developers.stellar.org/docs/build/guides/freighter/sign-soroban-xdrs).
- Fund separate test accounts for XLM transaction fees with [Stellar Lab](https://lab.stellar.org/). Payer needs the **Blend testnet USDC** token funded via the [Blend testnet faucet](https://testnet.blend.capital/), not Circle standard testnet USDC. The exact reviewed asset is `CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU`. Classic receiving accounts need the corresponding trustline. AutoSplit does not auto-fund or add trustlines.
- Connect worker account and select **Use as worker**, enter draft percentages and real destination addresses. Review, sign and submit rule, verify exact receipt. Select **Check saved on-chain rule**: only a successful actual read of a non-null rule displays its ledger and exact saved destinations/percentages. Unsaved draft fields do not constitute proof. Link creation itself never reads or sends; it may produce a clearly labeled unverified draft.
- Create payer link with validated public G-address and optional amount explicitly selected. Share it yourself. For public deployment, the base URL is the approved HTTPS AutoSplit site. A local candidate link is localhost-only. No private information or wallet credential is included. A link does not prove that the worker address belongs to the person claiming it.

## Guards
- Unknown/duplicate request parameters, invalid G checksum, missing worker, malformed/zero/overprecision amount or unsafe link origin rejected. No arbitrary contract, network, payer, redirect or RPC endpoint from link accepted. No automatic RPC on opening a link.
- Link mode hides worker maintenance and local percentages, fixes recipient and explicitly requested amount, and pins the public reviewed contract, WASM and testnet asset. When the payer has no wallet, no read or simulation starts. Missing active rules stop instead of silently paying the entire amount to the worker.
- A prepared payer request stores the exact saved rule from its actual read/simulation. Both wallet signing and sending re-read the saved rule through existing verified RPC; if it differs or disappears, the action is refused. The existing contract's expected-rule comparison remains the final atomic guard. Sign and submit remain separate explicit actions; existing reviewed-envelope, fee, pending-journal and receipt safeguards retained.
- Added explicit field errors and local inline results before any network; invalid percentages clear old chart widths.

## Evidence
- 33 SDK tests (27 retained, six new including strict query/amount/identity, actual read method with mocked verified deployment, missing-rule rejection before pay_checked and stale-rule guard through real signReviewed/sendReviewed entry points). TypeScript and Vite build pass.
- 28 browser checks from built local assets: share link flow with/without amount, hidden simulator in payer mode, exact prefill, no-wallet refusal, malicious query, field-specific errors, cleared invalid chart and mobile; zero external/non-GET attempted, zero JS errors. [Browser receipt](payer-link-browser-receipt.json). Mock/fixture checks are not actual payments.
- Actual read-only public Stellar testnet check of the earlier disposable worker in [live receipt](LIVE-TESTNET.md): ledger 6491854, saved 20% savings to `GAKNGG7Y6Q2DATNDRGOR64YPXIUIPSQEHI2FQFG3BCFC37HNLY3DRMGB`, 10% cash-out to `GDBRBMVB3B7UHGQBOQIN6LHR7ZZTICNO4Y4V5OVTGRHHJSO3X4MZLZUF`. [Public read receipt](payer-link-public-read.json). No signature, payment, wallet access or submission occurred. This verifies the new read path on historical public worker; do not copy disposable accounts into a wallet.
- Original actual 500 →350/100/50 payment remains earlier independent proof. Hosted extension connection and signing through the new interface have not been independently executed; actual payments through the production headless preparation path are verified above. Direct atomic Blend routing and zkTLS remain separate research, not claimed features.
