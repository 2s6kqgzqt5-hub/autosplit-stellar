# AutoSplit testnet collaboration delivery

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

## Reusable payer link release

Prepared against the preceding public design revision. The freelancer can save one on-chain rule and share a validated worker public address with optional requested amount. The payer page reads and simulates the saved rule, requires explicit wallet sign/send and rejects absent or stale rules. No passive interception, atomic Blend route or zkTLS is claimed. [Exact product acceptance, evidence and prerequisites](docs/PAY-LINK-ACCEPTANCE.md). Hosted and verified through exact asset readback and a clean-browser test.


The approved public repository is [AutoSplit Stellar](https://github.com/2s6kqgzqt5-hub/autosplit-stellar) and its public testnet demo is [hosted over HTTPS](https://2s6kqgzqt5-hub.github.io/autosplit-stellar/). The live site now serves the reusable payer-link release. No contest submission or mainnet use. Original project code is MIT-licensed; third-party rights are unchanged.

- This design revision adds a purpose-built payment-routing diagram, simulator result ledger, mobile-first input and clearer testnet action review. It preserves R3 financial and safety logic. [Design acceptance](docs/DESIGN-ACCEPTANCE.md) records 27 SDK tests, strict TypeScript/Vite build, 19 new presentation/browser checks, 18 first-use checks and 22 browser regressions. The 12 previously passed contract host tests and 9 R3 race/identity browser cases are historical evidence; contract and compiled WASM unchanged.
- The simulator illustrates 500 → 350 spendable / 100 savings / 50 cash-out. It requires no wallet and moves no tokens. Atomic rollback and stale rule protections apply to the actual testnet payment contract.
- Start: [START-HERE.md](START-HERE.md). The exact static release is included in `web/dist` and can be served locally via HTTP.
- Earlier actual testnet payment: [500 test-USDC split](docs/LIVE-TESTNET.md). Separate [Blend supply and withdrawal](docs/LIVE-BLEND.md) and [localhost passkey account/reconnect/rule](docs/LIVE-PASSKEY.md) were verified. R3's [read-only historical check](docs/r3-historical-readonly.json) recomputed the previous payment envelope hash; it was not a new transaction.
- The prior split, Blend and passkey proofs do not constitute a fresh integrated end-to-end journey. Actual recipient first-use acceptance and real hosted extension-wallet authorization remain unverified. The hosted passkey path is intentionally disabled pending verified sponsor/origin. No real off-ramp, audited/mainnet functionality or guaranteed yield.

Compiled WASM SHA256: c9d1692c073303e65c5752c3d548669f6bb56ad4ca28a5464d816864fb6f2cb3.

Current checksum authority: RELEASE-SHA256SUMS.txt. Prior source and live transaction manifests and docs/historical-release-manifest-f3dd3d43.txt are historical. See [R3 acceptance](docs/R3-ACCEPTANCE.md) for the previous verification scope.

