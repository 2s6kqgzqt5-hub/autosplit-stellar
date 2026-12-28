# AutoSplit — start here

Original AutoSplit code: [MIT license](LICENSE). [Third-party terms and notices](THIRD-PARTY-NOTICES.md).

## Direct Blend testnet release

Choose only **Wallet** or **Blend**. Wallet receives savings into your selected address; Blend supplies savings directly on each client payment. Connect your own testnet wallet; verify the installed reviewed code; review, sign and separately submit one atomic constructor. Read the resulting own vault, set your rule, check the exact confirmation and independently read the saved rule before sharing a link. Your client connects their own funded wallet and reads your stored on-chain rule, then explicitly reviews, signs and submits each payment. Ordinary transfers are not intercepted. Your vault owns Blend supply; only your own owner wallet can authorize withdrawals. Maintenance renewal is still unadmitted; exact TTL health can be read, and archived entries are not automatically restored.

Actual R3 historical testnet lifecycle: 5 test USDC received from a separate payer; 3.5 to worker, 0.5 cash-out, 1 supplied directly to the canonical Blend pool, yielding 9,201,289 raw bToken shares. Owner withdrew 0.25 and 0.7499999 test USDC (one raw rounding unit): final bTokens/idle/collateral/liabilities zero. [Payment](https://stellar.expert/explorer/testnet/tx/789e7454a5019cf7e119e19602cfeef60aadad436667d9deeb2ddaf36dd775bc), [partial withdrawal](https://stellar.expert/explorer/testnet/tx/4d79f4ce69f8a30b30b4d3b949d8d8ee5f0d594f4ca3e4362bf06260ee43408b), [final withdrawal](https://stellar.expert/explorer/testnet/tx/67fd8cea7ee785b2bc3e669f99f39f01f19b39a75f214229a317c62590a6e5bf). [Exact lifecycle evidence](docs/R11-R3-ACTUAL-LIFECYCLE.json), SHA-256 11da6bc74e5d568d013bc958e0902790d662be55f15afc84dd0efdbc5c40df14. Both disposable vaults are rejected as user destinations. This historical SDK test is not a real recipient browser-extension acceptance test. No mainnet, real cash-out, zkTLS settlement claim or contest submission.

The optional manual Blend deposit and withdrawal are preserved under advanced wallet tools, not a second savings choice. Workers approve the initial saved rule and later changes; only the payer authorizes each payment. Fresh user and payment source admission is enabled only for exact reviewed R3 code and own verified testnet vault identity, with explicit user approval. Requires Varial/Freighter on TESTNET, XLM fees, canonical Blend test USDC and necessary trustlines. User-specific deployment costs are shown before signing. Nothing is automatically funded or signed. This release provides a Testnet-only user-owned vault path. The exact economic lifecycle was executed on Testnet with isolated accounts; the browser workflow was independently tested with synthetic wallet and RPC fixtures, not a real recipient wallet. [Release acceptance](docs/R11-RELEASE-ACCEPTANCE.md).
## Consumer testnet release

The consumer UI presents the payment amount, three allocations, savings choice and a single next action. A clean desktop/mobile review passed 34/34 checks. See [R5 acceptance and exact limitations](docs/R5-CONSUMER-ACCEPTANCE.md). The previously hosted R5 supports wallet payment and separate Blend supply; this direct Blend release adds the independently verified direct Blend route described above. The standalone [TLS evidence](https://2s6kqgzqt5-hub.github.io/autosplit-stellar/tls-evidence/) records synthetic proof verification, not an integrated verifier.

## Verified reusable payment proof (28 December 2026)

One worker saved a 70/20/10 rule on the existing reviewed testnet contract. Two actual independent payer transactions then used that same rule: 500 test USDC split into 350 / 100 / 50, and 250 into 175 / 50 / 25. Both transaction envelopes, ledger receipts and transfer identities were rechecked through Horizon and Soroban RPC. The worker did not sign either payment or update the rule. Read-only adverse simulations rejected a stale rule and insufficient payer balance; no additional transaction was sent.

- [First payment, ledger 6492012](https://stellar.expert/explorer/testnet/tx/0665bc3843a88d8306b9052797b9e962b03b386fda515abdb32cb75f4b70dedd)
- [Second payment, ledger 6492014](https://stellar.expert/explorer/testnet/tx/b55810413d5c1c24fe10b72688453af913bbb939da30fb6804775211059efd48)
- [Exact independent readback](docs/r4-two-payments-proof.json) (public disposable test accounts only).

The actual signed payments used the production saved-rule/prepare/request parsing path in an isolated headless harness, not a hosted browser-extension wallet. The hosted UI was separately tested in a fresh no-extension browser: 28/28 checks passed, including desktop/mobile, six malicious-link rejections and no-wallet guards; no external or non-GET requests or JS errors. [Hosted acceptance receipt](docs/r4-hosted-browser-receipt.json). This is not real browser-wallet signing. Savings in this test were transferred to a classic savings account, not directly supplied to Blend. The payment evidence does not establish zkTLS linkage to settlement, mainnet, real funds, live off-ramp or contest submission.

## Reusable payer link — current candidate

See [payer-link acceptance](docs/PAY-LINK-ACCEPTANCE.md) for the product path, exact Blend testnet asset/trustline prerequisites, explicit worker saved-rule check, optional amount link, and payer read/simulate/review/sign/send process. The reusable payer-link release is hosted and verified; no contest submission is claimed. Only payments via AutoSplit apply the saved rule; ordinary wallet transfers are not intercepted. Link creation, simulator, actual two-payment harness and historical receipts are separate proof scopes.


**Stellar testnet only.** The approved public testnet demo is hosted at [AutoSplit](https://2s6kqgzqt5-hub.github.io/autosplit-stellar/), and the [source repository](https://github.com/2s6kqgzqt5-hub/autosplit-stellar) is public. The hosted site now serves the reusable payer-link release; all nine served assets matched its staged build. No mainnet or audit claim.

1. Open the public demo or clone/download the source. No private-repository invitation is needed to view the public project.
2. To run this exact release locally, from the repository root run `python -m http.server 4173 --bind 127.0.0.1 --directory web/dist`.
3. Open **http://localhost:4173/**. Edit amount and percentages, then select **Run demo payment** to simulate 500 → 350 spendable / 100 savings / 50 cash-out. This no-wallet simulator never moves tokens. The separate live testnet workspace is below it and its reviewed contract is prefilled.
4. Open **http://localhost:4173/passkey-demo.html** for the separate local self-funded testnet passkey demo. Only use isolated test funds; follow the explicit steps. The hosted passkey path is deliberately disabled pending a verified origin and sponsor.

## What changed

- [Design acceptance](docs/DESIGN-ACCEPTANCE.md): an original payment-routing workspace, interactive allocation diagram, separate simulated result ledger, compact display without losing exact precision, mobile layout and explicit live review navigation.
- R3 protections retained: missing payment/rule account fields show actionable errors before RPC. Receipt checks keep the clicked hash immutable; another tab's pending submission cannot be cleared by an older result.
- Terminal receipts must decode a normal or fee-bump envelope whose TESTNET hash matches the requested hash. This binds transaction identity; it does not independently prove the RPC-reported execution status.

## Evidence and limits

- Historical design candidate: 27 SDK tests, strict typecheck/build, 19 new presentation checks, 18 first-use checks and 22 browser regressions passed. See [design acceptance](docs/DESIGN-ACCEPTANCE.md). The [R3 acceptance](docs/R3-ACCEPTANCE.md) separately records its 9 race/identity browser cases.
- Earlier actual testnet proofs: [500 test-USDC split](docs/LIVE-TESTNET.md), [separate Blend deposit/withdrawal](docs/LIVE-BLEND.md), [separate localhost passkey flow](docs/LIVE-PASSKEY.md). R3's [read-only receipt check](docs/r3-historical-readonly.json) matched the existing payment hash, not a new transaction.
- Clean browser detected no Varial/Freighter extension. Real hosted extension-wallet authorization, recipient acceptance, and an integrated split-to-Blend journey remain unverified. No public-host sponsor configuration, real off-ramp, mainnet use or contest submission.

The current `RELEASE-SHA256SUMS.txt` covers every intended release file except itself. Prior source/live/legacy release manifests are historical evidence, not the current release checksum list.

