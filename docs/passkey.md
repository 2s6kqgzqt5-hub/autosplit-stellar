# Optional passkey worker — staged, not live-proven

This integration is present but deliberately disabled by default in the supplied build. Smart Account Kit 0.11.1 is unaudited. Use only isolated testnet accounts and test assets. Do not enter private keys, fund the default shared deployer, use mainnet, or add payment credentials.

For an expressly authorized test deployment, an operator must independently verify a stable HTTPS origin, a testnet fee sponsor configured to accept that origin AND the intended contract calls, and the exact network. A public demo relayer is not proof it will sponsor AutoSplit. Set VITE_PASSKEY_ENABLED=true, VITE_PASSKEY_ORIGIN to that exact origin and VITE_PASSKEY_RELAYER to the approved sponsor. Rebuild. Never include API secrets in Vite env variables.

The app verifies the official account WASM c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1 and the WebAuthn verifier CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F / e63a030d0f1a1481e36059a4837c433083b33e704c1f9625b7314795b6d72b76 against live read-only testnet. The actual deployed account spec was decoded and SDK encoding matched the exact typed inner arguments for set_rule, clear_rule, noncollateral supply and withdrawal. No passkey, sponsor submission or wallet was created during this check.

Explicit operator actions only: create a test account using the configured sponsor (autoFund=false), or connect an existing verified passkey; select the smart worker; review the exact operation; then click sign-and-submit. The SDK re-simulates for actual WebAuthn auth and submits through the specified relayer. The UI persists a non-secret intent before the call, binds any returned exact tx hash, and blocks another action until an exact SUCCESS/FAILED receipt is observed. An unknown hash requires manual sponsor/ledger investigation, not an automatic retry. Do not treat the unsigned intent hash as a transaction hash.

Live acceptance still required: sponsor/origin approval, actual isolated WebAuthn create/restore, exact successful account deployment, set_rule through worker account, payer's verified 500-unit split, worker-authorized supply/withdraw separately, wrong-account and failed/ambiguous receipts. This prototype does not claim successful live passkey or Blend execution.

Sources:
- https://github.com/stellar/smart-account-kit
- https://github.com/stellar/smart-account-kit/blob/main/docs/deployments-protocol-27-2026-07-09.md
- https://github.com/stellar/smart-account-kit/blob/main/docs/deployments-stellar-accounts-0.8-2026-10-25.md
