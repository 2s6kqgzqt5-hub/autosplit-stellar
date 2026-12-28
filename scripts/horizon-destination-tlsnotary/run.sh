#!/usr/bin/env bash
set -euo pipefail
umask 077
HERE="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
WORK=$(mktemp -d)
trap 'rm -rf -- "$WORK"' EXIT
# No externally supplied target, credentials, environment URL, or wallet input.
git clone --depth 1 --branch v0.1.0-beta.1 https://github.com/tlsnotary/tlsn.git "$WORK/source"
cd "$WORK/source"
test "$(git rev-parse HEAD)" = 40a069565a2eaecbb5e691dbc634be20e8498daf
git apply --check "$HERE/tlsnotary-destination.patch"
git apply "$HERE/tlsnotary-destination.patch"
rustup toolchain install 1.95.0 --profile minimal
export CARGO_BUILD_JOBS=3 RUST_LOG=warn RUST_BACKTRACE=0
# Offline policy tests use only generated dummy content. Build then one real origin run.
timeout 1200 cargo +1.95.0 test --locked --release -p tlsn-examples --features tlsn/mozilla-certs --example attestation_verify
timeout 300 cargo +1.95.0 build --locked --release -p tlsn-examples --features tlsn/mozilla-certs --example attestation_prove --example attestation_present --example attestation_verify
timeout 180 target/release/examples/attestation_prove > "$WORK/prove.log" 2>&1 || { echo 'PROVE FAILED; review bounded origin/runtime. No proof.'; exit 1; }
timeout 30 target/release/examples/attestation_present > "$WORK/present.log" 2>&1
timeout 30 target/release/examples/attestation_verify > "$WORK/verify.log" 2>&1
grep -Fx 'HORIZON DESTINATION REPORT VERIFIED (local demonstration notary)' "$WORK/verify.log"
grep -Fx 'reported_successful=true operation=invoke_host_function transfer=true' "$WORK/verify.log"
grep -Fx 'destination=GDQ5UYPKRS5CM2GIFNVIBYJ7I24ZXLY7YT4EXVHYQ7WKA3NQJHNREOCF' "$WORK/verify.log"
grep -Fx 'asset=USDC issuer=GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56' "$WORK/verify.log"
cp example-json.presentation.tlsn "$WORK/valid.presentation.tlsn"
python3 - "$WORK/valid.presentation.tlsn" "$WORK/tampered.presentation.tlsn" <<'PY'
import sys
from pathlib import Path
raw = Path(sys.argv[1]).read_bytes()
old = b"GDQ5UYPKRS5CM2GIFNVIBYJ7I24ZXLY7YT4EXVHYQ7WKA3NQJHNREOCF"
new = old[:-1] + b"G"
assert raw.count(old) == 1, "must alter exactly one revealed destination byte"
Path(sys.argv[2]).write_bytes(raw.replace(old, new, 1))
PY
cp "$WORK/tampered.presentation.tlsn" example-json.presentation.tlsn
set +e
timeout 30 target/release/examples/attestation_verify > "$WORK/tamper.log" 2>&1
status=$?
set -e
[[ "$status" == 101 ]]
grep -F 'hash opening does not match any commitment' "$WORK/tamper.log" >/dev/null
# All checks passed. Only the redacted presentation + its changed test twin are
# encoded in the job log. No raw attestation, secrets, raw body, or artifact
# storage usage. Public-repo job logs are visible; no deployment or git push.
cat "$WORK/verify.log"
printf 'tamper_negative_exit=%s reason=hash-opening-mismatch\n' "$status"
sha256sum "$WORK/valid.presentation.tlsn" "$WORK/tampered.presentation.tlsn"
echo 'BEGIN VALID REDACTED PRESENTATION BASE64'
base64 -w 76 "$WORK/valid.presentation.tlsn"
echo 'END VALID REDACTED PRESENTATION BASE64'
echo 'BEGIN ALTERED REDACTED PRESENTATION BASE64'
base64 -w 76 "$WORK/tampered.presentation.tlsn"
echo 'END ALTERED REDACTED PRESENTATION BASE64'
