# Findings: Auto-split (checked 28 Dec 2026)

## Changes the design
1. **Blend needs the position owner's signature.** `submit` calls `spender.require_auth()` and, if
   different, `from.require_auth()` (blend-contracts-v2, pool/src/contract.rs). A payer cannot
   silently save into the worker's position. So: pay() first, worker taps "Save" after.
2. **Blend testnet uses its own test USDC** (CAQCF...RCJU), not Circle's testnet USDC.
3. **TestnetV2 is not v2.1.** blend-ui has a v2.1 testnet backstop (CBGSFY6N...U6DI) and its PR #238
   describes an active "Testnet v2.1" pool. Its address was not found. Copy it from
   testnet.blend.capital, or do not claim v2.1.
4. Supplying is blocked only in Frozen pool states; "On Ice" still accepts supply.

## Smart Account Kit (0.11.1)
- Needs Node >= 22.12 and @stellar/stellar-sdk ^17.4.0.
- Its authors label it unaudited. Testnet only.
- Testnet IDs are in web/.env.example. The demo relayer sponsors fees; it may not stay available.
- Passkeys are tied to the site's domain: pick the demo domain before creating demo accounts.

## Not verified
- Nothing has been deployed or run on testnet.
- Whether the pool currently accepts this supply call, or the v2.1 pool address.
- Whether the relayer will sponsor calls to this contract.

## Sources
- https://github.com/blend-capital/blend-contracts-v2
- https://github.com/blend-capital/blend-utils (testnet.contracts.json)
- https://github.com/blend-capital/blend-ui
- https://github.com/stellar/smart-account-kit
- https://lumenloop.com/events/stellar-hacks-full-orbit
