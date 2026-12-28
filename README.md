# AutoSplit — Stellar testnet payment routing

Get paid once, and your money is already where it needs to go.

**Public demo:** [Open AutoSplit](https://2s6kqgzqt5-hub.github.io/autosplit-stellar/) · [public source repository](https://github.com/2s6kqgzqt5-hub/autosplit-stellar). At preparation of this design candidate, the existing approved public site served R3; candidate promotion and fresh public readback are separate. See [start here](START-HERE.md) for the exact local build.

**Design revision:** original interactive payment-routing workspace with clear editable simulator inputs, diagram and simulated receipt ledger, first-screen mobile allocation, separate live testnet workspace, and staged action review. [Design acceptance](docs/DESIGN-ACCEPTANCE.md) documents browser and visual verification. The simulator moves no tokens. Financial and custody logic is unchanged from R3.

**Earlier actual testnet evidence:** the exact AutoSplit contract was deployed and the 500 test-USDC split verified on Stellar testnet; see [live proof](docs/LIVE-TESTNET.md). Separate [Blend supply and withdrawal](docs/LIVE-BLEND.md) both succeeded after a bounded write-resource correction. The [local self-funded passkey demo](docs/LIVE-PASSKEY.md) creates a smart account, reconnects with WebAuthn and sets a real testnet rule. The hosted sponsor-based passkey path is disabled pending verified origin/sponsor. Hosted extension-wallet authorization remains unverified.

The R3 first-use and receipt-integrity update adds local input validation before RPC, exact immutable receipt checks across tabs and terminal envelope hash binding on TESTNET. A matching envelope identifies the transaction; the RPC-reported execution status is not independently proved cryptographically by that hash. See [R3 acceptance evidence](docs/R3-ACCEPTANCE.md). The earlier split, separate Blend actions and localhost passkey flow are not proof of a newly integrated split-to-Blend journey or recipient acceptance. No new transaction, mainnet/audit claim, or contest submission.


## Try it locally (no wallet or chain required)

From the project directory:
```sh
cd web
npm ci --ignore-scripts
npm run typecheck
npm test
npm run dev -- --host 127.0.0.1
```
Open the local URL printed by Vite. For the self-funded verified passkey demo, use `http://localhost:4173/passkey-demo.html` when serving the compiled build below. The simulator is explicitly simulated: 500 units split 70% spending, 20% savings, 10% cash-out. Try a second payout to see insufficient balance refused. Reset to run again. No token moves in demo mode.

For the fastest no-install entry point, the included `web/dist` is the production static build: serve it over HTTP locally (e.g. `python -m http.server 4173 --bind 127.0.0.1 --directory web/dist`). Do not use a file:// URL. No external scripts required for the local demo.

## Real testnet journey (verified deployment is prefilled)

1. Use a separate, already funded Stellar TESTNET wallet (Varial/Freighter). Never use mainnet. No private key input.
2. The verified AutoSplit contract ID is prefilled. The UI independently verifies the exact included payment WASM hash and test token against testnet ledger state.
3. Connect the worker, select “Use as worker,” set destination addresses and percentages, review the rule, sign in the wallet, then explicitly submit. Check the exact transaction hash until SUCCESS. No auto retries.
4. Switch to the payer account and reconnect. Set the worker address, enter 500 test USDC, review the actual on-chain rule and simulated split. Sign and then submit separately. Check the exact hash. Each terminal receipt must have a matching TESTNET envelope hash; the result is RPC-reported status, and a newer pending hash is kept separate. Ambiguous submission is not success and blocks a new preparation until final receipt. The non-secret pending hash persists over reloads; a browser with Web Locks is required for cross-tab submission serialization.
5. The contract sends directly to worker, savings, and cash-out destination. It never holds the money; there is no real off-ramp. Savings yield is not guaranteed. If savings destination equals the worker, the worker may separately review a supply/withdrawal request to Blend TestnetV2; it is never automatic or signed by the payer.

## Contract and evidence

```sh
cargo test --locked -p split
cargo build --locked -p split --target wasm32v1-none --release
```
The included exact reviewed WASM is `contracts/split/tests/fixtures/split.wasm` SHA256 c9d1692c073303e65c5752c3d548669f6bb56ad4ca28a5464d816864fb6f2cb3. Deploy that exact compiled file, not an unreviewed rebuild. See docs/deployment.md for the separate manual testnet steps and remaining gate.

Host tests include actual compiled WASM invocation, exact division and rollback. The contract's original save/withdraw stubs refuse calls by design; the browser calls the actual pinned Blend pool directly (worker-owned position, no intermediation). Smart Account Kit 0.11.1 is verified live using the actual localhost demo; see [proof](docs/LIVE-PASSKEY.md). The main hosted sponsor-based flow is a separately configured route. No license granted by this build.
