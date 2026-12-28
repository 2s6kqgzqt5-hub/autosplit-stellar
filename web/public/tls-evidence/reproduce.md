# Independently verify the recorded synthetic invoice

Download the original and altered proof and synthetic-invoice-demo.patch together. The patch contains fictional fixture inputs known for reproduction; no real customer or financial data. The browser does not rerun verification. Use Bash, Git and official Rustup (https://rustup.rs/) with Rust 1.95.0. Dependencies require internet initially; verifying the saved presentation requires no wallet or network service.

    set -euo pipefail
    EVIDENCE="$PWD"
    git clone --depth 1 --branch v0.1.0-beta.1 https://github.com/tlsnotary/tlsn.git tlsn-invoice
    cd tlsn-invoice
    test "$(git rev-parse HEAD)" = 40a069565a2eaecbb5e691dbc634be20e8498daf
    git apply "$EVIDENCE/synthetic-invoice-demo.patch"
    rustup toolchain install 1.95.0 --profile minimal
    cargo +1.95.0 build --locked --release --example attestation_verify
    cp "$EVIDENCE/recorded-invoice.presentation.tlsn" example-json.presentation.tlsn
    ./target/release/examples/attestation_verify
    cp "$EVIDENCE/tampered-invoice.presentation.tlsn" example-json.presentation.tlsn
    if ./target/release/examples/attestation_verify; then
      echo "FAIL: altered presentation accepted"; exit 1
    else
      echo "Negative control rejected; inspect error for hash opening mismatch."
    fi

Original recorded CLI verification at 2026-12-28 19:09:30 UTC: SYNTHETIC INVOICE PASS, paid/savings, hidden values shown with X. The altered proof must reject before application logic, with transcript hash-opening mismatch, as recorded.

For a fresh synthetic session only:

    cargo +1.95.0 build --locked --release --example attestation_prove --example attestation_present --example attestation_verify --bin tlsn-server-fixture
    ADDR=127.0.0.1 PORT=49162 target/release/tlsn-server-fixture &
    server=$!
    trap 'kill "$server" 2>/dev/null || true' EXIT
    sleep 2
    SERVER_PORT=49162 target/release/examples/attestation_prove
    target/release/examples/attestation_present
    target/release/examples/attestation_verify

This creates new local synthetic artifacts; never distribute example-json.secrets.tlsn or raw attestation. Test CA and known test-only notary key are not production trust anchors. This does not establish actual payout, on-chain privacy or any predicate about amounts; hidden field lengths remain visible. SHA-256 checks exact bytes, not economic settlement.
