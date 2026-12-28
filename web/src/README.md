# Web client
- split.ts: immutable payment WASM hash, deployed token verification, exact rule simulation.
- wallet.ts: wallet account/network binding, immutable signed transaction, explicit submission, exact receipt.
- demo.ts: local balances, no network or keys.
- blend.ts and blend-spec.json: direct V2 non-collateral supply/withdrawal, exact pinned public deployment spec, no automatic deposits or claims.
- passkey.ts: optional Smart Account Kit 0.11.1, actual canonical deployed account and verifier verification, worker-owned typed operations; disabled until operator explicitly enables verified HTTPS origin and approved testnet fee sponsor. Requires separate live acceptance.
- custody.ts / passkey-custody.ts: non-secret durable journals; ambiguous submissions block duplicate preparation.
