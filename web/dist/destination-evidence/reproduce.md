# Verify the recorded actual public destination presentation

Run 52391851143, exact source commit 1d480856b0a0c186ea54390345b37a6643b54257, job 162058150170 success. The direct testnet transfer report selectively authenticates one canonical test-USDC destination, not amount/source/other transfers or actual Airtm payout.

Download valid.presentation.tlsn, tampered.presentation.tlsn and tlsnotary-destination.patch into one folder. Build official Rust 1.95.0 in an approved environment; verifying these recorded proof bytes requires no wallet or live payment.

    set -euo pipefail
    EVIDENCE="$PWD"
    git clone --depth 1 --branch v0.1.0-beta.1 https://github.com/tlsnotary/tlsn.git tlsn-destination
    cd tlsn-destination
    test "$(git rev-parse HEAD)" = 40a069565a2eaecbb5e691dbc634be20e8498daf
    git apply "$EVIDENCE/tlsnotary-destination.patch"
    rustup toolchain install 1.95.0 --profile minimal
    cargo +1.95.0 build --locked --release -p tlsn-examples --features tlsn/mozilla-certs --example attestation_verify
    cp "$EVIDENCE/valid.presentation.tlsn" example-json.presentation.tlsn
    target/release/examples/attestation_verify
    cp "$EVIDENCE/tampered.presentation.tlsn" example-json.presentation.tlsn
    if target/release/examples/attestation_verify; then
      echo "FAIL: altered destination proof accepted"; exit 1
    else
      echo "Negative rejected; inspect error for hash opening mismatch."
    fi

Expected valid output: HORIZON DESTINATION REPORT VERIFIED (local demonstration notary); actual public Horizon origin, exact tx789e...775bc, successful=true, operation invoke_host_function, transfer=true; destination GDQ5UYPKRS5CM2GIFNVIBYJ7I24ZXLY7YT4EXVHYQ7WKA3NQJHNREOCF; canonical USDC issuer GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56; amount withheld. Negative must fail cryptographically at hash opening, not only application policy.

The local test-only notary key is publicly known; do not trust it in production. Disclosed facts are a source report, not independent consensus, recipient ownership, hidden amount predicate, private ledger or Airtm provider receipt. Actual Airtm delivery requires authorized provider-origin receipt with exact completed payout/destination binding.
