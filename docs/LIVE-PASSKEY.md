# Live passkey sign-in acceptance

**Verified from the actual built local demo** using a disposable browser virtual WebAuthn authenticator and a new fee payer funded only on TESTNET. No existing wallet, real identity, mainnet funds or external fee sponsor. Four visible steps succeeded in order:

1. Free Friendbot test XLM fee payer created in memory.
2. Smart Account Kit created [a live testnet smart account](https://stellar.expert/explorer/testnet/tx/f300a6f73208ce24248579f68409203b435728de268278db25de4da36ad993a0), ledger 6486563.
3. Disconnected and reconnected by WebAuthn; the exact account's ownership verified.
4. [Passkey-authorized sample AutoSplit rule](https://stellar.expert/explorer/testnet/tx/1383cca8fccbee4238d45c20f5e3c9ac1721de685e986b898fe96a12534dadb8), ledger 6486565, was independently checked against RPC and Horizon, and the exact rule was read back. No payment was sent in this demo.

[Public UI receipt](live-passkey-ui-receipt.json) and [screenshot](passkey-demo-verified.png). Canonical test-account and verifier WASM were verified before deployment. An earlier isolated SDK path also succeeded; this receipt is the stronger actual-page test.

## Run it

From the project root, serve the included compiled app: `python -m http.server 4173 --bind 127.0.0.1 --directory web/dist`. Open **http://localhost:4173/passkey-demo.html** (not the file directly). Click the four steps in sequence. A real user's browser will prompt for a passkey; our test used a virtual authenticator. The disposable fee-payer key is held only in memory; do not reload or deposit real funds.

The hosted sponsor path in the main application remains disabled until a stable HTTPS origin and sponsor authorization are configured. This is separate from the working local self-funded testnet demonstration.
