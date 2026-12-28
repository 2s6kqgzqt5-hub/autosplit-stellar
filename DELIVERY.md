# AutoSplit private collaboration delivery

This repository contains the working local TESTNET build with R3 first-use and receipt-integrity updates. The previously verified live payment core remains documented separately; not audited or mainnet-ready.

- 12 previously passed contract host tests (contract and compiled WASM unchanged); 27 SDK tests, strict TypeScript/Vite build, 18 first-use checks, 22 browser regressions and 9 race/identity browser cases passed for R3.
- Core demo: 500 -> 350 spendable / 100 savings / 50 cash-out. Atomic rollback and stale rule protections.
- Start: read START-HERE.md. A ready static build is included in web/dist. Serve it locally over HTTP.
- Live payment core verified: [live evidence](docs/LIVE-TESTNET.md). Blend supply and withdrawal are both verified on testnet: [live evidence](docs/LIVE-BLEND.md). [Actual browser passkey demo](docs/LIVE-PASSKEY.md) verified account creation, reconnect and sample rule. The R3 [read-only historical check](docs/r3-historical-readonly.json) recomputed the previous payment envelope hash; no new transaction. Earlier payment, Blend and passkey proofs are distinct, not a new integrated end-to-end run. Remaining: actual first-use/recipient access, real extension-wallet popup, integrated split-to-Blend flow and public-host sponsor configuration, plus publication/license/submission approval. No mainnet use.
- Existing content is private; no public license has been granted.

Compiled WASM SHA256: c9d1692c073303e65c5752c3d548669f6bb56ad4ca28a5464d816864fb6f2cb3.

Current checksum authority: RELEASE-SHA256SUMS.txt. Prior source and live transaction manifests and docs/historical-release-manifest-f3dd3d43.txt are historical. See [R3 acceptance](docs/R3-ACCEPTANCE.md).
