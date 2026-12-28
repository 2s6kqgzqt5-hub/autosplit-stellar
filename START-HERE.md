# AutoSplit — start here

**Working testnet demonstration, privately delivered.** No real money, no audited/mainnet claim.

1. Clone the repo or use GitHub's download feature after accepting the invitation.
2. From the repository root run `python -m http.server 4173 --bind 127.0.0.1 --directory web/dist`.
3. Open http://localhost:4173/ for the ordinary split and testnet wallet workflow. The verified contract is prefilled.
4. Open http://localhost:4173/passkey-demo.html for the complete self-funded local passkey demo. Follow the four buttons; only free test XLM is used.

## Verified live proof

- [500 test-USDC split 350/100/50 and invalid refusal](docs/LIVE-TESTNET.md).
- [5 test-USDC Blend V2 deposit and withdrawal](docs/LIVE-BLEND.md).
- [Actual app passkey creation, reconnect, and rule change](docs/LIVE-PASSKEY.md).
- 12 compiled contract host tests, 24 SDK tests, strict typecheck, production build, 22 independent desktop/mobile browser checks, and actual passkey page end-to-end with a disposable virtual authenticator.

Not performed: real-wallet browser extension popup acceptance, live hosted sponsor configuration, off-ramp, mainnet, public repo/site, license grant or contest submission. The local demo does not need a sponsor. Public launch and submission are separate release steps.
