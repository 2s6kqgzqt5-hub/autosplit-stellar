# AutoSplit private collaboration delivery

This repository contains the reviewed V3 with independently verified live Stellar TESTNET payment core; not audited or mainnet-ready.

- 12 contract host tests, including execution of the compiled WASM; 24 SDK tests; TypeScript typecheck and Vite build; 22 independent desktop/mobile local browser checks.
- Core demo: 500 -> 350 spendable / 100 savings / 50 cash-out. Atomic rollback and stale rule protections.
- Start: read README.md. A ready static build is included in web/dist. Serve it locally over HTTP.
- Live payment core verified: [live evidence](docs/LIVE-TESTNET.md). Blend supply and withdrawal are both verified on testnet: [live evidence](docs/LIVE-BLEND.md). [Actual browser passkey demo](docs/LIVE-PASSKEY.md) verified account creation, reconnect and sample rule. Remaining: real extension-wallet popup and public-host sponsor configuration, plus publication/license/submission approval. No mainnet use.
- Existing content is private; no public license has been granted.

Compiled WASM SHA256: c9d1692c073303e65c5752c3d548669f6bb56ad4ca28a5464d816864fb6f2cb3.
