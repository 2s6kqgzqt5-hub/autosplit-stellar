# AutoSplit testnet collaboration delivery

## Reusable payer link candidate

Prepared against the preceding public design revision. The freelancer can save one on-chain rule and share a validated worker public address with optional requested amount. The payer page reads and simulates the saved rule, requires explicit wallet sign/send and rejects absent or stale rules. No passive interception, new transaction, atomic Blend route or zkTLS is claimed. [Exact product acceptance, evidence and prerequisites](docs/PAY-LINK-ACCEPTANCE.md). Pending controlled promotion and hosted readback.


The approved public repository is [AutoSplit Stellar](https://github.com/2s6kqgzqt5-hub/autosplit-stellar) and its public testnet demo is [hosted over HTTPS](https://2s6kqgzqt5-hub.github.io/autosplit-stellar/). At preparation of this design revision the live site served R3; candidate promotion and final public readback are separate. No contest submission, mainnet use, or new license grant.

- This design revision adds a purpose-built payment-routing diagram, simulator result ledger, mobile-first input and clearer testnet action review. It preserves R3 financial and safety logic. [Design acceptance](docs/DESIGN-ACCEPTANCE.md) records 27 SDK tests, strict TypeScript/Vite build, 19 new presentation/browser checks, 18 first-use checks and 22 browser regressions. The 12 previously passed contract host tests and 9 R3 race/identity browser cases are historical evidence; contract and compiled WASM unchanged.
- The simulator illustrates 500 → 350 spendable / 100 savings / 50 cash-out. It requires no wallet and moves no tokens. Atomic rollback and stale rule protections apply to the actual testnet payment contract.
- Start: [START-HERE.md](START-HERE.md). The exact static candidate is included in `web/dist` and can be served locally via HTTP.
- Earlier actual testnet payment: [500 test-USDC split](docs/LIVE-TESTNET.md). Separate [Blend supply and withdrawal](docs/LIVE-BLEND.md) and [localhost passkey account/reconnect/rule](docs/LIVE-PASSKEY.md) were verified. R3's [read-only historical check](docs/r3-historical-readonly.json) recomputed the previous payment envelope hash; it was not a new transaction.
- The prior split, Blend and passkey proofs do not constitute a fresh integrated end-to-end journey. Actual recipient first-use acceptance and real hosted extension-wallet authorization remain unverified. The hosted passkey path is intentionally disabled pending verified sponsor/origin. No real off-ramp, audited/mainnet functionality or guaranteed yield.

Compiled WASM SHA256: c9d1692c073303e65c5752c3d548669f6bb56ad4ca28a5464d816864fb6f2cb3.

Current checksum authority: RELEASE-SHA256SUMS.txt. Prior source and live transaction manifests and docs/historical-release-manifest-f3dd3d43.txt are historical. See [R3 acceptance](docs/R3-ACCEPTANCE.md) for the previous verification scope.
