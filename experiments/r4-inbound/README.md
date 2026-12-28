# AutoSplit R4: dedicated inbound wallet and automatic split (Stellar Testnet)

**Experimental public-source snapshot, not a payable service or a production integration.** Full isolated testnet lifecycle verified; no real AirTM payment, mainnet integration, continuously hosted keeper, user wallet validation, or production deployment shown. Existing R3 payer-invoked product remains separate.

## Actual evidence

- Exact compiled R4 WASM SHA256: `7df732a83db236eeeeb63a5a122ff17d3b037cc9093b9b5d6c0541b3a1b1d8b2`. Exact ABI file: `5189f3917c5d32c7bd9a555ab1ae7d11168a3be336260279277c80b6c9b1e1d3`.
- `RESULT.json` is a compact receipt; `live-evidence.json` contains the full public-only transaction, role, balance, authorization and position evidence.
- Two actual independent ordinary classic Stellar PaymentOps each credited 5 test USDC to a dedicated G deposit. After one finite allowance and dual-auth configuration, two subsequent fee-paying keeper-only transactions each routed 3.5 to owner, 0.5 cashout and 1 directly to actual pinned Blend reserve. Exact allowance decreased 10→5→0; old balance 0.5 was preserved, stale nonce rejected in unsigned simulation, owner revoked the rule and withdrew 2 test USDC. No worker/deposit repeated authorization during sweeps. Actual cumulative test fees 5.428364 fake test XLM; no real payment.
- Historical completed/revoked vault: CBS2Z6LGX5KBRQQUMHYV7QQCVSZAHONNKPB5SLVFFVAOBERBYGUBEKPA. Historical inbound G: GDBCGBJV4BL7NXP5MJQKE32NM72IACSXOCIFVCB7QB5R3MSHIMBHNY6W. **Do not pay either address.** They are disposable proof actors, not an end-user destination.
- `R4-LOCAL-RECEIPT.json` and `R4-AUTOSWEEP-REVIEW.md` are immutable *pre-live* host-test receipts. Their old HOLD wording is historical, superseded for the bounded testnet lifecycle only by RESULT and live evidence; production remains unproven. `R4-unsigned-upload-cost.json` is historical estimated quote, not actual paid fee. `R3-TTL-LOCAL-RECEIPT.json` documents the prior TTL-only offline revision.

## Reproduce

Use public repo https://github.com/2s6kqgzqt5-hub/autosplit-stellar at exact base commit `34fa442e56906037cae3e8e8e3a7efa27632e145`. This folder is an additive source snapshot, not a full workspace; build in a fresh checkout of the exact base. Ensure LF line endings (e.g. `git -c core.autocrlf=false clone`).

From the root of that checkout, with these artifacts in a separate directory (replace RELEASE with the actual folder path):

```sh
git checkout --detach 34fa442e56906037cae3e8e8e3a7efa27632e145
git apply --binary RELEASE/AutoSplit-PayVault-R2-offline.patch
git apply RELEASE/R3-TTL-minimal-source.patch
git apply RELEASE/R3-TTL-regression-tests.patch
git apply RELEASE/R3-TTL-docs.patch
cp contracts/payvault/tests/fixtures/payvault.wasm contracts/payvault/tests/fixtures/payvault-r2.wasm
git apply RELEASE/R4-auto-sweep-source.patch
git apply RELEASE/R4-auto-sweep-tests.patch
cargo +1.101.0 build -p payvault --release --target wasm32v1-none --locked
cp target/wasm32v1-none/release/payvault.wasm contracts/payvault/tests/fixtures/payvault.wasm
cargo +1.101.0 test -p payvault --locked
```

Requires Rust 1.101.0, wasm32v1-none target, locked Soroban SDK 23.5.3. Compare your exact hashes to this release; no live actions necessary. Expected R2 fixture SHA `31a8758ecddcd3a8e943e431b1cf6b7360e0f18458ef30e6ff0259a9844bc023`; exact R3 base library source SHA `58d7b52802c6c59693ea97172d88a61abf7825f2e05923aacf344c197882a088`; R4 lib.rs SHA `73627da6851076ed6a1a19ff316df4643f30a3003ed26c0271d4f2bc973fe651`, tests SHA `9db0d2fb7acad2d8859300ae4b7868a61ba0e24bd7c017d6185468b0249b8eb7`, lock SHA `fe44c19308456392179c34489645903821df0063973f13f56ec256ea944e352e`. Reconstructed exact source copies and R2/R4 test fixtures in `source/payvault/`; workspace manifest and locked Cargo copied for comparison. Prior 32/32 host tests and separate 32/32 independent replay succeeded, plus independent native test SAC G host proof. No testnet transaction needed for these tests.

## Security/product boundaries

A dedicated G wallet receives ordinary supported canonical test USDC. Receiving funds is not a callback; an independently fee-funded keeper must observe balance and submit the checked sweep. Fixed baseline protects old funds as a floor, not individual deposit provenance; another source depositing the same canonical asset may also qualify. Exact finite allowance, expiry, monotonic nonce and balance/rule/amount guard are mandatory. Revoking route plus allowance removes standing authority; do not replace allowance while an active route remains. Withdrawal requires owner consent. AirTM support for the relevant address/memo and asset has not been demonstrated in this proof. No secrets, raw signed transaction envelopes or private execution logs are included.