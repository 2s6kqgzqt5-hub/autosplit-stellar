# Direct Blend release acceptance

The actual R3 economic test used isolated Testnet accounts and the exact uploaded reviewed code. A payer sent 5 test USDC: 3.5 to the worker, 0.5 to a separate destination and 1 directly into the official Blend pool; owner withdrawals returned 0.25 and 0.7499999 USDC. Exact public receipts and position changes were independently verified. One smallest unit rounded down. Both historical disposable vault addresses are expressly blocked as user destinations.

- [Actual lifecycle](R11-R3-ACTUAL-LIFECYCLE.json)
- [Independent Soroban code, receipt, signature and position readback](R11-independent-economic-rpc.json)
- [Independent Horizon transfers and balances](R11-independent-economic-horizon.json)
- [Independent browser acceptance](R11-independent-browser-receipt.json): 21 positive desktop/mobile synthetic wallet checks and five cold mobile negative checks. The actual browser bundle used offline synthetic signatures and intercepted RPC. It did not use a real recipient's signing wallet or submit real chain transactions. The actual economic proof was separately executed on Testnet in an isolated SDK harness.

The user connects their own Testnet wallet, creates or verifies their own vault, explicitly signs and submits the saved rule, and shares the verified link. The payer explicitly signs and submits their own payment. Ordinary wallet transfers are not intercepted. Test XLM and exact Blend test USDC/trustlines are prerequisites. The standalone TLS proof is synthetic and not settlement-linked. No real off-ramp, mainnet, actual hosted recipient wallet acceptance, live maintenance renewal, automatic restoration, or contest submission is claimed.
