# AutoSplit R4: local dry-run watcher

**Watches, does not auto-sweep.** No signer, send, provider connector or hosted process is included; no wallet creation, keys, real/provider access, transaction or deployment was performed for this package. An eligible result is an unsigned simulation only, not active automation. The existing public product contains a read-only single poll and an explicitly injected one-shot test harness, not an operational continuous keeper. The purpose here is to let a worker/operator see if their dedicated testnet deposit would qualify repeatedly without risking funds.

The two adjacent upstream packages are exact public source from `28c87e7bbad74c82553b1b416c216b2f7caff0b1` under `experiments/r4-inbound/keeper-read` and `keeper-oneshot`. All five manifest entries in each verified byte-for-byte from public GitHub. The supervisor uses only `read` and `simulate` from the reviewed reader, and the reviewed `runOnce` with `execute:false`. The canonical RPC is hardcoded `https://soroban-testnet.stellar.org`, Stellar testnet only; no endpoint override.

## Start

1. Complete your own authorized testnet R4 setup first; record its exact vault contract, owner, deposit wallet, independent funded keeper public address, saved rule and baseline/minimum/maximum/cap/expiry values. Do not use someone else's historical demo vault. Use only public testnet addresses and configuration. Save as `pin.json` against `pin.example.json` below (placeholder values deliberately invalid). All token amounts are raw 7-decimal test USDC units; expiry is ledger number. Never enter a seed/private key.
2. Use an existing local Stellar SDK web project directory containing `node_modules/@stellar/stellar-sdk` (the reviewed AutoSplit web checkout with dependencies installed). Node 22+. An initial **new, unused session only** requires an empty journal. Do not truncate an existing journal.
3. On PowerShell, from this package directory, use:

```powershell
if (-not (Test-Path -LiteralPath .\journal.jsonl)) { New-Item -ItemType File -Path .\journal.jsonl | Out-Null }
node .\watch.mjs .\pin.json .\journal.jsonl 'C:\path\to\autosplit-stellar\web' 50000 30 2880
```

`50000` is an example simulation fee ceiling in stroops, not a quote or fee authorization; default CLI interval 30 seconds and 2880 polls (approximately 24 hours excluding backoff and request time). Every poll reads verified R4 identity, canonical SAC, rule, allowance, nonce and actual balance before an eligible simulation; same-ledger freshness guard can decline if the ledger changes. Run with fewer polls for a shorter session. First output `WATCH_STARTED` describes the local observation loop only; `ELIGIBLE_DRY_RUN` is a validated unsigned simulation (args, split amounts, fee, hash), `WAITING_FOR_FUNDS` means no eligible amount, and `BACKOFF` means a transient read failure. Duplicate unchanged eligible observations are suppressed, without mutating the journal. `Ctrl+C` stops after the in-flight read completes. Error backoff capped at 300 seconds; terminal config/identity changes, revoked/exhausted route, invalid/partial journal, fee refusal and repeated transient failures stop rather than retry indefinitely.

If `PENDING_CUSTODY` appears, the exact recorded hash is retained, all polling stops, and the exit code is 2. Do not erase the journal or retry the transaction. Use the reviewed separately authorized keeper harness to reconcile exact hash, receipt and state. The supervisor cannot sign, send or reconcile. The lock `<journal>.watch.lock` is acquired exclusively on the canonical resolved path; after a crash it may remain. Only after independently confirming no watcher process remains and reconciling any pending hash should the operator remove that stale lock. No auto-removal based on file age. Normal stop removes its own lock.

## Offline QA

```powershell
$env:STELLAR_SDK_DIR='C:\path\to\autosplit-stellar\web'
node --test .\supervisor.test.mjs ..\keeper-read\keeper.test.mjs ..\keeper-oneshot\oneshot.test.mjs
```

44/44 passed on actual local SDK (14 new supervisor tests + 20 public read planner + 10 public one-shot tests). Test keys generated only in memory, no real network access. `node --check watch.mjs` passed and CLI rejects absent mandatory parameters. No actual continuous RPC run is claimed; this lane uses offline tests and public source inspection. The earlier actual executed testnet R4 lifecycle established two independent classic incoming payments followed by separate keeper-only sweeps and Blend supply; it does not establish a continuously running hosted keeper or AirTM integration.
