# Stellar testnet deployment gate

Status: VERIFIED PAYMENT CORE ON TESTNET. See [live proof](LIVE-TESTNET.md) for the exact successful deployment, payment and failure control. The instructions below document optional repeat setup; do not redeploy unnecessarily.

Known official Blend testnet metadata was independently read through https://soroban-testnet.stellar.org (network passphrase Test SDF Network ; September 2015).
- TestnetV2 pool: CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF
- pool WASM SHA256 a41fc53d6753b6c04eb15b021c55052366a4c8e0e21bc72700f461264ec1350e, deployed bytes fetched and hashed; spec used in actual SDK encoding.
- test USDC: CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU, SAC, 7 decimals, confirmed in pool get_reserve_list at ledger 6481399. Pool config status 0. Exact runtime identity read again at ledger 6481408. These are read-only observations, not deposit or withdrawal proof.
- Official Blend community migration discussion describes the testnet faucet banner at https://testnet.blend.capital; verified using free test tokens from the public faucet. This is Blend's test asset, not Circle USDC. Availability/amount must be checked for the intended account.

Only after explicit deployment approval, use a fresh isolated testnet identity, independent of real wallets. Check Stellar CLI network configuration and the actual RPC testnet passphrase. The official CLI documents constructor parameters after --:
```sh
stellar contract deploy --wasm contracts/split/tests/fixtures/split.wasm --source-account YOUR_ISOLATED_TESTNET_ALIAS --network testnet -- --token CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU --pool CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF
```
This command writes testnet state. It is documented for a human-controlled authorized rehearsal, the live proof records the separately verified SDK deployment of the same WASM. Verify returned contract ID by fetching WASM, comparing the exact hash, and inspecting token in the instance. Set the worker rule from the worker account; pay from a separate funded test payer. Record exact successful transaction hashes, before/after balances (payer -500, spendable +350, savings +100, cash-out +50), and contract/token/network/block. A deliberately insufficient or stale-rule payment must fail without partial balance changes. Do not publish an unverified link, sign on mainnet, use real funds, or auto-retry unknown submissions.

Sources:
- https://developers.stellar.org/docs/tools/cli/stellar-cli
- https://developers.stellar.org/docs/build/guides/conventions/verify-deployed-contract
- https://github.com/blend-capital/blend-contracts-v2/blob/main/pool/src/contract.rs
- https://github.com/blend-capital/blend-utils/blob/main/testnet.contracts.json
- https://github.com/blend-capital/blend-contracts-v2/discussions/64
- https://github.com/stellar/freighter-developer-docs/blob/main/extension/installation.md
