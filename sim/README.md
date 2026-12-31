# Simulator

Makes the three records of a small shop's payments: the shop's orders, the payment company's messages and the bank's
statement. It breaks some of them on purpose and writes down which, so the matching can be checked against known answers.
Everything here is simulated: the shop, the people, the payments and the bank.

## Commands

Run these from the main folder. `node sim/src/cli.js --help` lists every option.

```
node sim/src/cli.js write --seed 42 --payments 1000
node sim/src/cli.js send --url http://localhost:5281
```

`write` makes the files. `send` makes the same files, then starts a new run on a running server, sends it the three records and asks
for them to be compared. It needs the server's `WEBHOOK_SECRET`, from the environment or from `.env` in the main folder. At the end it
prints the run's id and the page's address.

`score` sends one run for each seed, waits for the checks, and compares what the server found with the answers. A problem counts as
found only when its kind, amount and ids are right:

```
node sim/src/cli.js score --seeds 1-10
```

The server starts `demo` itself when someone presses the button on the site. It fills a run that already exists and prints two
lines of JSON: how many problems it planted, and later the score. It writes no files, and takes the secret only from the
environment.

**What to make**

| Option | Meaning | Normally |
|---|---|---|
| `--seed` | the same seed and options give the same bytes, on any machine | 42 |
| `--payments` | how many payments, up to 100,000 | 1000 |
| `--as-of` | the moment the records are judged at, in UTC. Payments start in the 30 days before it | 2026-12-30T00:00:00.000Z |
| `--refund-due-days` | how many days a refund may take. Sent with the run, so the check uses the same number | 5 |
| `--rate CODE=0.02` | how many of one problem: 0.02 of 1,000 payments is 20. Can be repeated | see `--help` |
| `--look-alikes` | how many harmless things that look like a problem, counted the same way | 0.05 |
| `--clean` | no problems or look-alikes, except the ones given a rate | off |
| `--out` | the folder for the files | `sim/dist/seed-<seed>` |

**How to send**

| Option | Meaning | Normally |
|---|---|---|
| `--url` | the server | http://localhost:5281 |
| `--duplicates` | share of messages sent twice | 0.1 |
| `--delays`, `--max-delay` | share sent late, and the longest delay in seconds | 0.1, 10 |
| `--shuffle` | share sent in each other's place | 0.1 |
| `--in-flight` | how many messages may wait for an answer at once | 10 |
| `--max-tries` | tries for one message | 5 |
| `--time-scale` | 0.1 makes every wait ten times shorter, 0 removes the waits | 1 |

After a 5xx, no answer in 10 seconds or a cut connection, the same message goes again after 0.5, 1, 2 and 4 seconds. After
a 4xx it isn't sent again. The command lists what wasn't delivered and ends with exit code 1.

## Files

| File | What's in it |
|---|---|
| `run.json` | the label, `asOf` and the days a refund may take |
| `orders.json`, `messages.json`, `bank-lines.json` | the three records, in the shapes of `docs/api.md`, without a run id |
| `answers.json` | what was planted. Only the scoring may read it, never the matching |

```json
{
  "options": { "seed": 42, "payments": 1000, "refundDueDays": 5 },
  "counts": { "DOUBLE_DEBIT": 10 },
  "problems": [
    {
      "code": "DOUBLE_DEBIT",
      "amountPaise": 49900,
      "orderIds": ["ord_7Kd02mQx1a"],
      "paymentIds": ["pay_9sXb3Rk1Zz", "pay_Lm20aQe7Yt"],
      "refundIds": [],
      "lineIds": ["line_c4Wn8Zp2Bd", "line_Xp5TqR81mK"]
    }
  ]
}
```

(Shortened: `options` and `counts` hold every option and all six codes.) `amountPaise` is the money in question, as
`docs/api.md` defines it: for a double debit the extra debit, for an amount mismatch only the difference. The id lists are
empty when nothing of that kind applies. An `UNMATCHED` line that could belong to two payments names both.

A late refund is late by `options.refundDueDays`, counted from the `refund.created` message. The matching has to use the
same number of days, or the answers don't apply.

## How the answers are checked

A test finds the problems again from the three records alone, with code that never sees the answers, and compares every
code, id and amount. It does this for several seeds, high rates and different due days. Another test compares the files of
seed 42 with a saved fingerprint, so a machine that makes different data is noticed.

## What is simplified

- An order has at most one planted problem. Real ones can have several.
- Money taken for a failed order and since given back counts as harmless. So does a refund that came late but has arrived.
- A bank line that only amount and time can tie to its payment has an amount no other order has, except in the cases
  planted to be unclear. Real shops aren't that kind.
- A bank line appears within a minute of the payment. Real statements can take days, so there is no "paid, but the bank
  line is still on its way" case.
- How often things fail, the prices and the delays are made up. They aren't measured from a real shop.
