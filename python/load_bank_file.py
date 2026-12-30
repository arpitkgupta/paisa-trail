"""Checks a bank's file and, with --run, loads it into a run and asks for the check.

python python/load_bank_file.py python/samples/northfield.csv
"""

import argparse
import sys
from pathlib import Path

from api import ApiError, post_signed, read_secret
from bank_file import BrokenFileError, read_bank_file

LINES_IN_A_REQUEST = 500
REJECTED_SHOWN = 20


def main(arguments=None):
    options = _read_options(arguments)
    try:
        bank, lines, rejected = read_bank_file(options.file.read_bytes())
    except (OSError, BrokenFileError) as error:
        return _fail(f"Nothing was loaded: {error}")

    print(f"{bank} file: {len(lines)} lines can be used, {len(rejected)} rejected.")
    for item in rejected[:REJECTED_SHOWN]:
        print(f"  row {item.row}: {item.reason}")
    if len(rejected) > REJECTED_SHOWN:
        print(f"  and {len(rejected) - REJECTED_SHOWN} more")
    if options.run is None:
        return 1 if rejected else 0

    # A missing bank line makes a good payment look like a problem, so leaving some out has to be a decision.
    if rejected and not options.skip_rejected:
        return _fail("Nothing was loaded. Fix the rejected rows, or add --skip-rejected to load the others.")
    if not lines:
        return _fail("Nothing was loaded: no row can be used.")
    try:
        _send(options.url.rstrip("/"), options.run, lines, read_secret())
    except ApiError as error:
        return _fail(f"Loading stopped: {error}. Run it again: lines already loaded are not added twice.")
    print(f"Loaded {len(lines)} lines into {options.run} and asked for the check.")
    return 0


def _send(url, run_id, lines, secret):
    for start in range(0, len(lines), LINES_IN_A_REQUEST):
        batch = lines[start:start + LINES_IN_A_REQUEST]
        post_signed(f"{url}/feeds/bank-lines", {"runId": run_id, "lines": batch}, secret)
    # Asked for only once every line is there, so a file that stops halfway is never judged.
    post_signed(f"{url}/feeds/check", {"runId": run_id}, secret)


def _read_options(arguments):
    parser = argparse.ArgumentParser(description="Check a bank's file, and load it into a run.")
    parser.add_argument("file", type=Path)
    parser.add_argument("--run", help="the run to load it into; without it the file is only checked")
    parser.add_argument("--url", default="http://localhost:5281")
    parser.add_argument("--skip-rejected", action="store_true", help="load the good rows even if some are rejected")
    return parser.parse_args(arguments)


def _fail(message):
    print(message, file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
