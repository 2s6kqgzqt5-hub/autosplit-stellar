# AutoSplit — put payday on autopilot

AutoSplit is a Stellar/Soroban testnet prototype for freelancers who want incoming USDC split into spending, savings and cash-out without redoing the allocation every payday. Savings can stay in a wallet or go directly to Blend.

**[Open the live app](https://2s6kqgzqt5-hub.github.io/autosplit-stellar/)** · **[See the actual two-payday experiment](https://2s6kqgzqt5-hub.github.io/autosplit-stellar/inbound-evidence/)** · MIT original project code

## Start here (no installation)

- Open the app. Enter an example payment and choose **Wallet** or **Blend**. Try the no-wallet demo to understand the split; it moves no funds.
- For ordinary incoming payments, open [Incoming payout setup (testnet)](https://2s6kqgzqt5-hub.github.io/autosplit-stellar/inbound-preview.html). Use your own separate owner and dedicated deposit G wallets; review finite cap, expiry, rule and both approvals. After exact on-chain verification the app exposes the deposit address. A separate funded keeper is still required; it is not automatically installed.
- Open the [two-payday evidence](https://2s6kqgzqt5-hub.github.io/autosplit-stellar/inbound-evidence/) to inspect the actual testnet receipts and totals. This is not a simulation or an address to pay.
- To try the existing payer-link testnet flow, connect your own Varial/Freighter wallet on Stellar TESTNET. Set your percentages and destinations, review, sign, submit and check the initial rule, then share the verified payment link. The client opens that link, connects their own funded testnet wallet, approves and submits payment. The worker does not approve each payment again. For direct Blend savings, create or verify your own vault before saving the rule. The app never asks for a private key.
- Use the [recorded destination proof](https://2s6kqgzqt5-hub.github.io/autosplit-stellar/destination-evidence/) and [transaction-status proof](https://2s6kqgzqt5-hub.github.io/autosplit-stellar/horizon-evidence/) for the actual TLSNotary evidence. The separate [hosted passkey experiment](https://2s6kqgzqt5-hub.github.io/autosplit-stellar/passkey-wallet.html) uses your own testnet fee-paying wallet to create an origin-specific passkey account and save a sample rule; it is not the direct Blend vault signer yet.

Testnet wallet flows require test XLM for network fees and the exact Blend test USDC asset/trustlines (not arbitrary testnet USDC). The app shows a review and fee before signing. Do not send real funds or pay historical proof accounts.

## What has actually worked

### Ordinary incoming payments: R4 (deployed isolated testnet experiment)

A dedicated worker-controlled classic Stellar G address received two separate ordinary 5 test-USDC payments. The recipient had granted a finite, revocable allowance and authorized a fixed split once. An independent fee-paying keeper then invoked the router after each deposit was observed, without another worker or deposit-account signature.

| Result | Verified total |
| --- | ---: |
| Two ordinary incoming payments | 10 test USDC |
| Worker spending wallet | 7 |
| Cash-out Stellar address | 1 |
| Real Blend pool supply | 2 |
| Original protected deposit balance | 0.5 retained |

Allowance decreased 10 → 5 → 0; nonce increased 1 → 2 → 3. The owner revoked the route, then withdrew the entire 2 test-USDC Blend position. Final vault balance and Blend position were empty. Actual separate experiment fees: 5.428364 test XLM (no real currency).

[Receipt walkthrough](https://2s6kqgzqt5-hub.github.io/autosplit-stellar/inbound-evidence/) · [Exact source, ABI, WASM, tests and reproducibility](experiments/r4-inbound/README.md) · [Actual receipts](experiments/r4-inbound/RESULT.json) · [Independent 12-transaction signature/state readback](experiments/r4-inbound/INDEPENDENT-LIVE-READBACK.json).

This is a real isolated on-chain demonstration of the automatic inbound mechanism. The [fresh-worker R4 browser setup](https://2s6kqgzqt5-hub.github.io/autosplit-stellar/inbound-preview.html) passed independent synthetic, reload-recovery and production guard tests. It can prepare and sign your own testnet setup with explicit wallet authorization; actual end-user extension signing remains unverified. Persistent keeper operation and actual AirTM integration are separate, unverified deployment work. The existing payer-link user flow stays available while those are completed.

### Client payment links and direct Blend: R3 (live testnet UI)

A separate testnet payer invoked the worker's saved rule directly: 5 test USDC split into 3.5 spending, 0.5 cash-out and 1 supplied to the real Blend pool. The worker withdrew 0.25 and 0.7499999 USDC, leaving no Blend shares (one raw unit rounding). [Actual lifecycle and independent evidence](docs/R11-RELEASE-ACCEPTANCE.md). The earlier 500 and 250 repeated wallet payments also used one saved rule ([receipts](docs/r4-two-payments-proof.json)). Hosted browser workflow tests use isolated wallet/RPC fixtures; actual end-user extension acceptance is not claimed.

### zkTLS: actual public source and destination evidence

TLSNotary MPC-TLS authenticated the public Horizon testnet transaction and a selected operation's canonical USDC destination while withholding amount, source and other transfer values. Each original presentation passed and one deliberately altered byte was rejected cryptographically. The receipt UI links evidence only when an exact successful historical hash and ledger match the recorded experiment. It does not invent proofs for future payments.

[Status proof](https://2s6kqgzqt5-hub.github.io/autosplit-stellar/horizon-evidence/) · [Destination proof](https://2s6kqgzqt5-hub.github.io/autosplit-stellar/destination-evidence/) · [Successful real MPC-TLS destination CI](https://github.com/2s6kqgzqt5-hub/autosplit-stellar/actions/runs/52391851143). The known test-only notary key and public ledger do not establish private chain data, proof of the hidden amount, independent production trust or actual AirTM completion.

## Architecture and AirTM fit

1. A payout provider sends a supported ordinary Stellar USDC payment to a dedicated user-controlled G wallet.
2. The user's finite on-chain allowance and exact stored rule permit a separate keeper to call the reviewed vault. The vault checks amount, nonce, baseline, expiry and destinations, then atomically routes the split. Revocation stops this permission.
3. The keeper pays its own network fee. The worker does not keep the website open or approve another allocation for each observed deposit. Without a funded available keeper, the funds remain in the dedicated wallet.
4. The public frontend is hosted free on GitHub Pages. Keeper and production proof service would be separate processes with controlled authorization; no secrets belong in the frontend or the public repo. This release provides a tested [read-only keeper planner and test wrapper](experiments/r4-inbound/KEEPER-NOTES.md), not a deployed continual service.

An ordinary wallet transfer cannot itself call Soroban. AirTM's specific supported payout method and exact asset must be validated before real integration; this prototype does not connect to AirTM accounts, claim off-ramp settlement, or support mainnet. Public [AirTM payout setup](https://help.airtm.com/en/support/solutions/articles/47001271876-step-by-step-guide-to-set-up-your-payout-method) and [API specification](https://api.enterprise.airtm.com/v2/openapi.json) describe a separate provider boundary. A production or actual provider payout proof needs authorized provider receipt access and an independently trusted notary.

## Run and verify locally

From the repository root, serve the committed static app as-is:

```sh
python -m http.server 4173 --bind 127.0.0.1 --directory web/dist
```

Open `http://localhost:4173/`. Hosted passkey credentials are origin-bound; the verified localhost passkey experiment is separately at `http://localhost:4173/passkey-demo.html`.

For development:

```sh
cd web
npm ci
npm test
npm run typecheck
npm run build
```

The R4 contract source snapshot includes exact WASM and tests, with locked Rust/Soroban dependencies and reproducibility commands in [R4 source README](experiments/r4-inbound/README.md). Independent local tests: R4 32/32 plus native SAC trustline test, and actual 12-receipt public testnet verification. Do not treat testnet contracts as audited production software.

[License](LICENSE) · [Third-party notices](THIRD-PARTY-NOTICES.md) · [Historical technical README](docs/README-R16-HISTORICAL.md)

### Reusable recipient proof and local watcher

- [Recorded proof for the actual R4 keeper sweep](https://2s6kqgzqt5-hub.github.io/autosplit-stellar/inbound-receipt-proof/) and [parameterized verifier source](scripts/horizon-reusable-destination/README.md). Public CI verified an authenticated selected recipient and rejected a one-byte alteration; it does not prove hidden amounts or real provider delivery.
- [Local dry-run watcher](experiments/r4-inbound/keeper-watch/README.md) repeatedly observes and simulates against testnet. It does not submit a transaction or operate a hosted keeper.
