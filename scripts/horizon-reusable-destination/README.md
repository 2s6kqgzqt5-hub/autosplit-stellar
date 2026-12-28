# Reusable public Stellar testnet receipt source attestation

Manual-only, standard public GitHub Actions Ubuntu runner. Two required public input values: exact 64-character lower-case transaction hash and canonical checksummed Stellar G account. Input is passed exclusively through environment, validated before network or build, and rendered as narrow Rust constants. Host and issuer cannot be changed. No credentials, secrets, wallets, transaction submission, custom URL, production check, or automated trigger.

First candidate: tx dce6d2e0f6e597aa3a8b463fe367b294063f891786c6c04ed51d927a97bcc010; destination GABH66QBSLY3TC6F57PNVFMRXOHD3XZB2XJ6HTZS36JAPWIB4H4LOMC4. This is a published disposable testnet keeper sweep, not Airtm. Ledger 6494211 is known independently, not a fact authenticated by this operations-only proof.

Local run with supported Ubuntu tools:
```sh
export HORIZON_TX_HASH='dce6d2e0f6e597aa3a8b463fe367b294063f891786c6c04ed51d927a97bcc010'
export HORIZON_DESTINATION='GABH66QBSLY3TC6F57PNVFMRXOHD3XZB2XJ6HTZS36JAPWIB4H4LOMC4'
bash scripts/horizon-reusable-destination/run.sh
```

Requires existing reviewed `scripts/horizon-destination-tlsnotary/tlsnotary-destination.patch`, official pinned TLSNotary repo/tag, Rust 1.95.0 with locked dependencies. The existing reviewed prove/present/verify machinery is unchanged except the exact generated policy. No public deployment. Valid and one-byte altered presentations are base64-encoded in the public log only after both verification and cryptographic tamper rejection succeed. Proof may be recovered from the delimited base64 section; retain digests.

To independently verify a saved artifact, clone TLSNotary v0.1.0-beta.1 at 40a069565a2eaecbb5e691dbc634be20e8498daf; apply the exact referenced patch; run `prepare.py --render crates/examples/attestation/horizon_policy.rs` with both expected env inputs; build `attestation_verify` with `cargo +1.95.0 build --locked --release -p tlsn-examples --features tlsn/mozilla-certs --example attestation_verify`; save artifact as `example-json.presentation.tlsn` at clone root; run `target/release/examples/attestation_verify`. Verifier inputs must come from independent intended hash and destination, not the prover's claimed output.

Strict policy supports one exact-shape invoke_host_function operation record and up to 32 asset balance changes; any incompatible HTTP or selected record/transfer schema, zero matches, or multiple matches abstains. A full-transcript prover enforces precisely one matching canonical test-USDC transfer; cryptographic selective disclosure then proves one authenticated matching revealed transfer, **not** that hidden transfers cannot match. The verifier enforces complete masking of unselected values and exactly one disclosed match. The amount, source, other transfer bodies and unrelated fields are withheld; their lengths/structural arrangement and public ledger data remain visible. No zero-knowledge predicate for hidden amount, real Airtm callback, actual network consensus, recipient ownership or production non-equivocating notary trust. Notary key is a known local demonstration key, not production trust.

TLSNotary upstream attribution, licensing and precise source are preserved by the existing pinned checkout/patch. This overlay is a source-only candidate until actual CI passes. No external run or transaction was performed by the author of this overlay.