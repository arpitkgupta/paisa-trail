"""A second opinion on the matching: compares what a running server found with the simulator's answers.

The simulator has its own scoring in JavaScript (sim/src/score.js). This one shares no code with it, so a mistake in
one of them shows up as a difference.

node sim/src/cli.js send --seed 42
python python/score.py --answers sim/dist/seed-42/answers.json --run run_...
"""

import argparse
import json
import sys
from collections import Counter
from pathlib import Path
from urllib.parse import quote

from api import ApiError, get

CODES = ("DEBITED_NOT_CONFIRMED", "CONFIRMED_NOT_SETTLED", "DOUBLE_DEBIT", "AMOUNT_MISMATCH", "REFUND_LATE", "UNMATCHED")
ID_LISTS = ("orderIds", "paymentIds", "refundIds", "lineIds")
MISTAKES_SHOWN = 10


def key_of(problem):
    """Everything that has to be right: the kind of problem, the money and every record it names."""
    ids = tuple(tuple(sorted(problem[name])) for name in ID_LISTS)
    return problem["code"], problem["amountPaise"], ids


def compare(planted, reported):
    """A problem only counts as found when all its details are right. Anything else is one missed and one false alarm.

    Counters, not sets: a problem reported twice is a false alarm the second time.
    """
    answers, results = Counter(map(key_of, planted)), Counter(map(key_of, reported))
    return {"found": answers & results, "missed": answers - results, "false alarms": results - answers}


def count_by_code(keys):
    counts = Counter()
    for (code, _, _), times in keys.items():
        counts[code] += times
    return counts


def read_reported(url, run_id):
    summary = get(f"{url}/api/runs/{run_id}/summary")
    if summary["matching"]["state"] != "done":
        raise ApiError("this run hasn't been checked yet")
    problems, cursor = [], ""
    while cursor is not None:
        page = get(f"{url}/api/runs/{run_id}/problems?limit=100&cursor={quote(cursor)}")
        problems += [{**item, "lineIds": [line["lineId"] for line in item["lines"]]} for item in page["problems"]]
        cursor = page["nextCursor"]
    return problems


def print_result(result):
    print(f"{'Problem':<24}{'Found':>7}{'Missed':>8}{'False alarms':>14}")
    counts = {name: count_by_code(keys) for name, keys in result.items()}
    for code in CODES:
        print(f"{code:<24}{counts['found'][code]:>7}{counts['missed'][code]:>8}{counts['false alarms'][code]:>14}")
    for name in ("missed", "false alarms"):
        for code, amount_paise, ids in list(result[name])[:MISTAKES_SHOWN]:
            print(f"  {name}: {code}, {amount_paise} paise, {' '.join(one for group in ids for one in group)}")


def main(arguments=None):
    parser = argparse.ArgumentParser(description="Score a checked run against the simulator's answers.")
    parser.add_argument("--answers", type=Path, required=True)
    parser.add_argument("--run", required=True)
    parser.add_argument("--url", default="http://localhost:5281")
    options = parser.parse_args(arguments)
    try:
        planted = json.loads(options.answers.read_text(encoding="utf-8"))["problems"]
        reported = read_reported(options.url.rstrip("/"), options.run)
    except (ApiError, OSError, ValueError, KeyError) as error:
        print(f"Couldn't score: {error}", file=sys.stderr)
        return 1
    result = compare(planted, reported)
    print_result(result)
    return 1 if result["missed"] or result["false alarms"] else 0


if __name__ == "__main__":
    sys.exit(main())
