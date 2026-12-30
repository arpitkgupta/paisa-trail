# Python tools

Two small command-line tools. They use only Python's own library, so there is nothing to install. Tested with Python 3.13.

## Load a bank's file

Banks give the same facts in different shapes. This reads three of them, checks every row, and loads the lines into a run
through the same signed API the simulator uses.

```
python python/load_bank_file.py python/samples/northfield.csv
python python/load_bank_file.py python/samples/northfield.csv --run run_... --url http://localhost:5281
```

The first only checks the file. The second loads it and asks for the check. It needs `WEBHOOK_SECRET`, from the environment
or from `.env` in the main folder.

The three banks and their files are invented:

| Format | Separator | Time | Money out and in |
|---|---|---|---|
| northfield | comma | `28/12/2026 14:44:30` | two columns, Withdrawal and Deposit |
| kestrel | semicolon | `2026-12-28 14:44:30` | one column: `-499.00`, `499.00-` or `(499.00)` is money out |
| bluewater | tab | `28-Dec-2026 02:44:30 PM` | a DR or CR column |

The format is recognised by its header, which may have other text above it. Times are read as Indian time and sent as UTC.
Amounts go from text to whole paise without a decimal number in between, so no paisa is lost to rounding.

**When something is wrong**

- A bad row is listed with its row number and the reason, such as a date that doesn't exist or a reference a spreadsheet
  shortened to `5.56E+11`. Nothing is loaded until it's fixed, or until you say `--skip-rejected`. A missing bank line
  can make a good payment look like a problem, so leaving one out has to be a choice.
- A file whose closing row is missing or gives another number of lines is refused as a whole. It was probably cut off.
- If the connection breaks halfway, run the same command again. A line's id is made from its contents, so lines that were
  already loaded aren't added twice. The check is only asked for after the last line.

**What it can't do:** two files that overlap are safe only when equal rows are in both the same number of times. A bank
with its own number for every line would solve that. The invented banks don't have one.

## Score a run

A second opinion on the matching. It compares what the server found with the simulator's answers, and shares no code with
the simulator's own scoring. A problem counts as found only when its kind, its amount and every id are right.

```
node sim/src/cli.js send --seed 42
python python/score.py --answers sim/dist/seed-42/answers.json --run run_...
```

Both tools end with exit code 1 when something is wrong.

## Tests

```
npm run test:python
```
