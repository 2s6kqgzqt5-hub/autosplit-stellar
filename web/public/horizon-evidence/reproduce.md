# Recorded actual Horizon source report — independent local verification

Successful public run: https://github.com/2s6kqgzqt5-hub/autosplit-stellar/actions/runs/52387920936
Exact source: f9815abcc14af52ee75a4d8f779e65dbcfa81764.
Both presentation downloads are exactly 9,390 bytes. Local byte recovery from published CI logs matched both printed SHA-256 hashes and exactly one changed byte at zero-based offset 7973, ledger 6493563 -> 6493564.

Download both presentations and tlsnotary-horizon.patch into a folder. Official Rust toolchain 1.95.0 and dependencies need initial installation/network; no wallet, live Stellar request, paid service or credentials are needed to verify these recorded presentations.

    set -euo pipefail
    EVIDENCE="$PWD"
    git clone --depth 1 --branch v0.1.0-beta.1 https://github.com/tlsnotary/tlsn.git tlsn-horizon
    cd tlsn-horizon
    test "$(git rev-parse HEAD)" = 40a069565a2eaecbb5e691dbc634be20e8498daf
    git apply "$EVIDENCE/tlsnotary-horizon.patch"
    rustup toolchain install 1.95.0 --profile minimal
    cargo +1.95.0 build --locked --release -p tlsn-examples --features tlsn/mozilla-certs --example attestation_verify
    cp "$EVIDENCE/valid.presentation.tlsn" example-json.presentation.tlsn
    target/release/examples/attestation_verify
    cp "$EVIDENCE/tampered.presentation.tlsn" example-json.presentation.tlsn
    if target/release/examples/attestation_verify; then
      echo "FAIL: altered presentation accepted"; exit 1
    else
      echo "Negative rejected; inspect error for hash opening mismatch."
    fi

Expected valid output: HORIZON SOURCE REPORT VERIFIED (local demonstration notary); origin=https://horizon-testnet.stellar.org; transaction_hash=789e7454a5019cf7e119e19602cfeef60aadad436667d9deeb2ddaf36dd775bc; reported_successful=true ledger=6493563 operation_count=1. Altered proof must fail cryptographically with hash-opening mismatch.

Known public test-only designated notary key is deliberately pinned for reproducibility; not production trust. This authenticates one HTTPS source's reported facts, not independently chain consensus, destination/amount or hidden-value predicates. Public ledger privacy is not provided.
