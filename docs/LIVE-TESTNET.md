# Live Stellar testnet acceptance: payment core

**Verified:** the exact reviewed AutoSplit WASM is deployed on Stellar TESTNET with the canonical Blend test USDC asset. No mainnet funds, production wallet or reusable signing keys were used.

- Contract: `CC6U4AKMXXBIJFS4NXLED24CKERPOBHRG3WB6RTLZW6ZHQOIFCW33MTR`
- WASM: `c9d1692c073303e65c5752c3d548669f6bb56ad4ca28a5464d816864fb6f2cb3`
- Payment: [transaction cace1183def6…](https://stellar.expert/explorer/testnet/tx/cace1183def6e0d787e1cd670ad48acbbb893cfc871d7840d21ca94a34e1492c) (ledger 6486362)
- Independently matched Soroban RPC and Horizon success receipts.
- 500 test USDC left the payer and exactly 350/100/50 entered the distinct worker/savings/cash-out accounts, from actual before/after balance reads.
- A payment exceeding the remaining payer balance was rejected in simulation without a signature or send, with no balance change.
- [Raw public receipt](live-testnet-receipt.json)

## Try it yourself

Serve `web/dist` over HTTP using the README, connect a **fresh funded testnet** Varial/Freighter wallet, choose worker/payer, then set the worker rule and review/sign/submit the payment. The verified contract is prefilled; the app checks its bytecode and token before preparation. The test accounts used in the receipt are disposable and not reusable. Do not copy them into your wallet.

The headless, in-memory test signer verified the actual on-chain core, not browser-extension popup acceptance. Current Blend and passkey integration acceptance is tracked separately. The cash-out destination is an address, not a real off-ramp.
