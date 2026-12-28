# Live Blend savings acceptance (TESTNET V2)

Verified actual 5 canonical test USDC supplied, then 5 withdrawn to the same worker. No mainnet funds used. The worker ended with the original 1000 test-USDC balance and one smallest bToken share unit remained (rounding dust).

- [Supply](https://stellar.expert/explorer/testnet/tx/d7f14244d08c52bd79ae56755cd49adfa1a05789ee60a962e2c1feeec5e9c6c8), ledger 6486434.
- [Withdrawal](https://stellar.expert/explorer/testnet/tx/d6b87765dfb1a148a0c393872ec6ecbc783173c711ce4c30efbade877a75fb23), ledger 6486435.
- First withdrawal [failed](https://stellar.expert/explorer/testnet/tx/50f2b5ef5bfd28b115855f566f4d027720c8a3d1764fe2171a3101b64e57f165) because actual write usage 996 exceeded simulated 968 bytes. No partial withdrawal.
- Corrected fresh withdrawal used 1224 byte capacity, same footprint and authorization, up to 0.01 test XLM additional resource fee reserve. No automatic retry.
- [Receipt](live-blend-receipt.json). The actual tested R2 harness uses this same resource and fee margin.

This is Blend TestnetV2, not v2.1. Wallet-extension popup and passkey acceptance remain separate.
