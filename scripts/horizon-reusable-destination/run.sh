#!/usr/bin/env bash
set -euo pipefail
umask 077
HERE="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
python3 "$HERE/prepare.py" --check
(cd "$HERE" && python3 -m unittest -v test_prepare)
WORK=$(mktemp -d)
trap 'rm -rf -- "$WORK"' EXIT
git clone --depth 1 --branch v0.1.0-beta.1 https://github.com/tlsnotary/tlsn.git "$WORK/source"
cd "$WORK/source"
test "$(git rev-parse HEAD)" = 40a069565a2eaecbb5e691dbc634be20e8498daf
BASE="$HERE/../horizon-destination-tlsnotary/tlsnotary-destination.patch"
git apply --check "$BASE"
git apply "$BASE"
python3 "$HERE/prepare.py" --render crates/examples/attestation/horizon_policy.rs
rustup toolchain install 1.95.0 --profile minimal
export CARGO_BUILD_JOBS=3 RUST_LOG=warn RUST_BACKTRACE=0
timeout 1200 cargo +1.95.0 test --locked --release -p tlsn-examples --features tlsn/mozilla-certs --example attestation_verify
timeout 300 cargo +1.95.0 build --locked --release -p tlsn-examples --features tlsn/mozilla-certs --example attestation_prove --example attestation_present --example attestation_verify
timeout 180 target/release/examples/attestation_prove > "$WORK/prove.log" 2>&1 || { echo 'PROVE FAILED; no proof'; exit 1; }
timeout 30 target/release/examples/attestation_present > "$WORK/present.log" 2>&1 || { echo 'PRESENT ABSTAINED; unsupported schema or ambiguous match; no proof'; exit 1; }
timeout 30 target/release/examples/attestation_verify > "$WORK/verify.log" 2>&1 || { echo 'VERIFY FAILED; no proof'; exit 1; }
grep -Fx 'HORIZON DESTINATION REPORT VERIFIED (local demonstration notary)' "$WORK/verify.log"
grep -Fx "transaction_hash=$HORIZON_TX_HASH" "$WORK/verify.log"
grep -Fx 'reported_successful=true operation=invoke_host_function transfer=true' "$WORK/verify.log"
grep -Fx "destination=$HORIZON_DESTINATION" "$WORK/verify.log"
grep -Fx 'asset=USDC issuer=GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56' "$WORK/verify.log"
cp example-json.presentation.tlsn "$WORK/valid.presentation.tlsn"
python3 - "$WORK/valid.presentation.tlsn" "$WORK/tampered.presentation.tlsn" <<'PY'
import os,sys
from pathlib import Path
raw=Path(sys.argv[1]).read_bytes()
old=os.environ["HORIZON_DESTINATION"].encode("ascii")
new=old[:-1]+(b"A" if old[-1:]!=b"A" else b"B")
assert raw.count(old)==1, "must alter exactly one revealed destination byte"
Path(sys.argv[2]).write_bytes(raw.replace(old,new,1))
PY
cp "$WORK/tampered.presentation.tlsn" example-json.presentation.tlsn
set +e
timeout 30 target/release/examples/attestation_verify > "$WORK/tamper.log" 2>&1
status=$?
set -e
[[ "$status" == 101 ]]
grep -F 'hash opening does not match any commitment' "$WORK/tamper.log" >/dev/null
cat "$WORK/verify.log"
echo 'Prover required a unique full-transcript match; verifier proves one revealed transfer only, not uniqueness among hidden transfers.'
printf 'tamper_negative_exit=%s reason=hash-opening-mismatch\n' "$status"
sha256sum "$WORK/valid.presentation.tlsn" "$WORK/tampered.presentation.tlsn"
echo 'BEGIN VALID REDACTED PRESENTATION BASE64'
base64 -w 76 "$WORK/valid.presentation.tlsn"
echo 'END VALID REDACTED PRESENTATION BASE64'
echo 'BEGIN ALTERED REDACTED PRESENTATION BASE64'
base64 -w 76 "$WORK/tampered.presentation.tlsn"
echo 'END ALTERED REDACTED PRESENTATION BASE64'