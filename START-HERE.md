# AutoSplit - start here

**Working local TESTNET build, with first-use and receipt-integrity improvements.** No real money, no mainnet/audit claim.

1. Accept the private repository invitation, then clone/download the repository.
2. From the repository root run `python -m http.server 4173 --bind 127.0.0.1 --directory web/dist`.
3. Open **http://localhost:4173/**. Click **Run demo payment** for a no-wallet simulated 500 → 350/100/50 split. The live testnet workspace is below it and its reviewed contract is prefilled.
4. Open **http://localhost:4173/passkey-demo.html** for the separate local self-funded testnet passkey demo. Only use isolated test funds; follow the four explicit steps.

## What changed

- Missing payment/rule account fields now show actionable errors before RPC.
- Receipt checks keep the clicked hash immutable; another tab's newer pending submission cannot be cleared by an older result.
- Terminal receipts must decode a normal or fee-bump envelope whose TESTNET hash matches the requested hash. This binds transaction identity; it does not independently prove the RPC-reported execution status.

## Evidence and limits

- Current browser build: 27 SDK tests, strict typecheck/build, 18 first-use checks, 22 browser regressions and 9 race/identity cases all passed. See [R3 acceptance](docs/R3-ACCEPTANCE.md).
- Older live proofs: [500 test-USDC split](docs/LIVE-TESTNET.md), [separate Blend deposit/withdrawal](docs/LIVE-BLEND.md), [separate localhost passkey flow](docs/LIVE-PASSKEY.md). R3 [read-only receipt check](docs/r3-historical-readonly.json) matched the existing split transaction hash, not a new payment.
- Clean browser detected no Varial/Freighter extension; real extension authorization, recipient access/first use, and one integrated split-to-Blend journey are not independently verified. Hosted sponsor setup, off-ramp, mainnet, public release and contest submission remain separate. The local no-wallet demo needs no sponsor.

The current `RELEASE-SHA256SUMS.txt` covers every intended release file except itself. Prior source/live/legacy release manifests are historical evidence, not the current release checksum list.
