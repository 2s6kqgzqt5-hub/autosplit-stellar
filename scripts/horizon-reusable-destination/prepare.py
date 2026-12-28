"""Validate public-only receipt parameters before any network/build work."""
import base64
import binascii
import os
import re
import sys
from pathlib import Path

def validate(tx, destination):
    if not re.fullmatch(r"[0-9a-f]{64}", tx):
        raise ValueError("transaction hash must be exactly 64 lowercase hex characters")
    if not re.fullmatch(r"G[A-Z2-7]{55}", destination):
        raise ValueError("destination must be a canonical Stellar G account")
    raw = base64.b32decode(destination, casefold=False)
    if len(raw) != 35 or raw[0] != (6 << 3):
        raise ValueError("destination must encode the account-id version")
    expected = binascii.crc_hqx(raw[:-2], 0).to_bytes(2, "little")
    if raw[-2:] != expected or base64.b32encode(raw).decode("ascii") != destination:
        raise ValueError("destination checksum or canonical encoding invalid")
    return tx, destination

def main():
    tx, dest = validate(os.environ.get("HORIZON_TX_HASH", ""), os.environ.get("HORIZON_DESTINATION", ""))
    if len(sys.argv) == 2 and sys.argv[1] == "--check":
        return
    if len(sys.argv) != 3 or sys.argv[1] != "--render":
        raise ValueError("usage: prepare.py --check | --render PATH")
    template = Path(__file__).with_name("horizon_policy.rs.in").read_text("utf8")
    if template.count("__TX_HASH__") != 2 or template.count("__DESTINATION__") != 1:
        raise ValueError("unexpected policy template")
    Path(sys.argv[2]).write_text(template.replace("__TX_HASH__",tx).replace("__DESTINATION__", dest),encoding="utf8")
if __name__ == "__main__":
    try:
        main()
    except (ValueError, binascii.Error) as error:
        sys.exit(str(error))