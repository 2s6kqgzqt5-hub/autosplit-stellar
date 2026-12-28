# AutoSplit — set your split once, get paid on your terms

Original AutoSplit code: [MIT license](LICENSE). [Third-party terms and notices](THIRD-PARTY-NOTICES.md).

## Connected first-use path
1. Connect Varial/Freighter on Stellar testnet. The connected worker wallet is the spendable destination; no second worker-address input is needed.
2. Set savings and cash-out percentages and receiving addresses in the rules card. Defaults are your connected worker wallet; when destinations coincide, funds arrive together. Cash-out is test USDC to an address, not an off-ramp.
3. Review the human-readable split. The next step is shown and scrolled into view: sign in wallet, separately send, then check the exact confirmation. Saving a rule is not a payment.
4. On confirmed rule transaction, the app independently reads the saved rule, compares it to the executed terms and enables the share link. Existing rules can be checked after connecting. Draft links cannot be created.
5. Open the link to preview what clients see. They connect their own testnet wallet, review the actual split and explicitly sign/send/check confirmation. Ordinary direct wallet transfers are not intercepted.
6. Optional Blend supply is separate after receiving funds into your wallet. The UI checks the exact Blend test USDC trustline, balance and XLM before supply. It reports actual simulation refusal details; no guaranteed withdrawal/liquidity, funding, automatic deposit or trustline changes.
Raw XDR, passkey and TLS fixture details are optional technical material, not required for the first-use journey. Earlier live testnet receipts are historical, not new or real browser-extension acceptance.
## Consumer testnet release

The consumer UI presents the payment amount, three allocations, savings choice and a single next action. A clean desktop/mobile review passed 34/34 checks. See [R5 acceptance and exact limitations](docs/R5-CONSUMER-ACCEPTANCE.md). Wallet payment and separate Blend supply are distinct; direct automatic Blend routing is not live. The standalone [TLS evidence](https://2s6kqgzqt5-hub.github.io/autosplit-stellar/tls-evidence/) records synthetic proof verification, not an integrated verifier.

## Verified reusable payment proof (28 December 2026)

One worker saved a 70/20/10 rule on the existing reviewed testnet contract. Two actual independent payer transactions then used that same rule: 500 test USDC split into 350 / 100 / 50, and 250 into 175 / 50 / 25. Both transaction envelopes, ledger receipts and transfer identities were rechecked through Horizon and Soroban RPC. The worker did not sign either payment or update the rule. Read-only adverse simulations rejected a stale rule and insufficient payer balance; no additional transaction was sent.

- [First payment, ledger 6492012](https://stellar.expert/explorer/testnet/tx/0665bc3843a88d8306b9052797b9e962b03b386fda515abdb32cb75f4b70dedd)
- [Second payment, ledger 6492014](https://stellar.expert/explorer/testnet/tx/b55810413d5c1c24fe10b72688453af913bbb939da30fb6804775211059efd48)
- [Exact independent readback](docs/r4-two-payments-proof.json) (public disposable test accounts only).

The actual signed payments used the production saved-rule/prepare/request parsing path in an isolated headless harness, not a hosted browser-extension wallet. The hosted UI was separately tested in a fresh no-extension browser: 28/28 checks passed, including desktop/mobile, six malicious-link rejections and no-wallet guards; no external or non-GET requests or JS errors. [Hosted acceptance receipt](docs/r4-hosted-browser-receipt.json). This is not real browser-wallet signing. Savings in this test were transferred to a classic savings account, not directly supplied to Blend. The payment evidence does not establish zkTLS linkage to settlement, mainnet, real funds, live off-ramp or contest submission.

**Public base demo:** [AutoSplit](https://2s6kqgzqt5-hub.github.io/autosplit-stellar/) · [public source](https://github.com/2s6kqgzqt5-hub/autosplit-stellar). The reusable payer-link release is hosted and verified.

**Why it exists:** workers can set a protected split rule on Stellar testnet, then share a reusable request. The payer reads and simulates the current saved on-chain rule, explicitly reviews/signs/submits once, and the existing atomic contract routes the payment directly to the destinations. The worker does not re-enter percentages for each payment through AutoSplit. Ordinary payments to a classic wallet are not intercepted.

**Judge-first path:** open the simulator for a no-wallet preview, then use a funded testnet worker wallet to save a rule, verify it, and create a public-address link with optional amount. Open the link as a payer: the worker and requested amount bind the request; no draft split percentages are sent. The payer must connect, read and simulate before signing. A link without a current saved rule fails closed. A changed rule requires a fresh review; the checked contract also guards against stale rules at execution. See [payer-link acceptance and prerequisites](docs/PAY-LINK-ACCEPTANCE.md).

**Testnet preparation:** Varial wallet (formerly Freighter), XLM fees, **Blend testnet USDC** and the associated receiver trustlines are required. This exact contract accepts asset CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU, not Circle standard testnet USDC. [Official wallet](https://varialwallet.com/) · [Stellar Lab](https://lab.stellar.org/) · [Blend faucet](https://testnet.blend.capital/). No automatic funding, trustline addition or guaranteed cash-out/yield.

**Evidence:** earlier [actual 500 test-USDC payment](docs/LIVE-TESTNET.md), [separate Blend supply/withdraw](docs/LIVE-BLEND.md), and [separate localhost passkey proof](docs/LIVE-PASSKEY.md) remain distinct. The local simulator does not move funds. Hosted extension signing, direct atomic Blend routing, integrated end-to-end payout, zkTLS and hosted sponsor/passkey acceptance remain unverified or not implemented. No mainnet/audit claim or contest submission.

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

Host tests include actual compiled WASM invocation, exact division and rollback. The contract's original save/withdraw stubs refuse calls by design; the browser calls the actual pinned Blend pool directly (worker-owned position, no intermediation). Smart Account Kit 0.11.1 is verified live using the actual localhost demo; see [proof](docs/LIVE-PASSKEY.md). The main hosted sponsor-based flow is a separately configured route. Original project code is MIT-licensed; see [LICENSE](LICENSE) and [third-party notices](THIRD-PARTY-NOTICES.md).


