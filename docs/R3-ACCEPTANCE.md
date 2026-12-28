# R3 acceptance: first-use and receipt integrity

This update corrects actual first-use and receipt-journal problems in the local app. It does not alter the contract or claim novelty for configurable payment splitting.

1. Blank payer and worker fields previously contacted the testnet RPC before validating the form. They now return useful field-specific errors without a network request.
2. Browser tabs previously showed stale pending state; checking receipt A while another tab replaced it with B could even resolve B using A's reply. R3 captures the clicked hash immutably, serializes terminal journal resolution with the same Web Lock as writers, and renders the checked result separately from the current pending journal. Newer B remains pending and blocks preparation. Errors and NOT_FOUND do not clear the journal.
3. SDK 17.5 can expose the requested hash as the returned `txHash`. Final status is now accepted for journal resolution only when the returned normal or fee-bump envelope decodes and its computed TESTNET transaction hash equals the requested hash. Missing, malformed, nonmatching or non-testnet receipts do not resolve pending. Hash binding proves envelope identity, **not** cryptographic authenticity of the provider-reported execution status or independent transfer/settlement confirmation.

## Current verified local build

- [27 SDK tests, strict typecheck and Vite build](r3-build-acceptance.json), all passed. Contract and compiled WASM unchanged; 12 prior compiled-contract host tests were not rerun.
- [18 first-use browser checks](r3-first-use-acceptance.json), all passed; no external requests or page errors. With Python server already running, first visible simulated 350/100/50 split took approximately 1.34 seconds from URL navigation in one isolated headless-browser observation. This is not live payment latency or a general performance promise.
- [22 browser regression checks](r3-browser-regression.json), all passed.
- [9 receipt race/identity browser cases](r3-receipt-identity-regression.json), all passed using intercepted synthetic JSON-RPC and unsigned XDR fixtures. The prior incorrect-envelope case reproduced before repair. No transactions signed or sent.
- [Read-only historical testnet receipt](r3-historical-readonly.json): recomputed TESTNET envelope hash matches the previously recorded successful payment `cace1183def6e0d787e1cd670ad48acbbb893cfc871d7840d21ca94a34e1492c`, ledger 6486362. This was an actual read-only check of an existing public transaction, not another transaction or new independent execution proof.

## What the earlier proofs establish

- [Live split](LIVE-TESTNET.md): actual historic 500 test-USDC split 350/100/50 and insufficient-payment refusal.
- [Blend](LIVE-BLEND.md): a separate live testnet supply and withdrawal of 5 test USDC.
- [Passkey](LIVE-PASSKEY.md): a separate localhost virtual-authenticator testnet account creation, reconnect and sample-rule action; no payment moved in that demo.

These are distinct proofs. They do not establish one integrated first-run split-to-Blend experience. No live transaction was replayed for R3. The earliest live path blocker in a clean browser was missing Varial/Freighter extension. Recipient repository access and actual first-use acceptance, normal browser extension authorization, public hosted sponsor/origin, real off-ramp, mainnet, public release and contest submission remain unverified or outside scope.

## Checksums

`../RELEASE-SHA256SUMS.txt` is the current complete release-list authority (all intended files except the manifest itself). The old release manifest is preserved as [historical f3dd3d43 evidence](historical-release-manifest-f3dd3d43.txt); the pre-existing `SOURCE-SHA256SUMS.txt`, `LIVE-BLEND-SHA256SUMS.txt` and `LIVE-PAYMENT-SHA256SUMS.txt` remain historical snapshots and are not current candidate checksum lists.
