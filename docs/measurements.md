# Measurements

All payments here are simulated. Everything was measured on 31 December 2026 on one laptop: AMD Ryzen 5 7520U (8 threads),
15.3 GB of memory, an NVMe SSD, plugged in, Windows 11, Node.js 24.13.1 and MySQL 8.0.46. MySQL writes to the disk at every
commit and has 128 MB of memory for data. Ordinary apps were open, and the online copy wasn't measured.

## Finding the problems

`node sim/src/cli.js score --seeds 1-10`, with the app running

| Runs | Payments | Planted | Found | Missed | False alarms |
|---|---|---|---|---|---|
| 10 | 10,000 | 650 | 650 | 0 | 0 |

A problem counts as found only when its kind, its amount and every id are right. The simulator that plants the problems is
ours too, so this can't show how it would do on real payments.

## Killing the server

`npm run bench:crash -- --seed 1`, then 2 and 3

The test sends 1,000 payments while it kills the server and a separate worker at 45 moments, some of them both at once. It
also repeats, delays and swaps messages. After each kill it looks in the database from outside, before restarting anything.

| Seed | Server killed | Worker killed | Requests cut off | Lost | Counted twice |
|---|---|---|---|---|---|
| 1 | 38 | 22 | 642 | 0 | 0 |
| 2 | 29 | 29 | 450 | 0 | 0 |
| 3 | 36 | 24 | 600 | 0 | 0 |

Each run ended with the same result as the same data without crashes.

Can this test fail? `npm run bench:prove` breaks one rule at a time in a copy of the server: answering before saving, marking
a message done too early, working without a transaction, and leaving out the unique key. The test caught all four.

MySQL and the laptop were never killed, so this says nothing about a power cut.

## Speed

`npm run bench:speed`

The middle one of 5 repeats, with the lowest and highest in brackets. Each repeat sent 4,231 messages, 10 at a time, as fast as
they were answered. "Handled" runs from the first message received to the last one finished.

| Workers | Accepted a second | Half answered within, ms | 99% answered within, ms | Handled a second |
|---|---|---|---|---|
| 0 | 922 (838 to 937) | 10.4 | 21.5 | - |
| 1 | 826 (726 to 885) | 11.2 | 28.1 | 127 (102 to 130) |
| 2 | 806 (757 to 846) | 11.8 | 26.5 | 188 (168 to 191) |
| 4, the normal setting | 676 (375 to 748) | 14.0 | 32.1 | 228 (130 to 253) |
| 8 | 568 (527 to 584) | 17.0 | 36.8 | 308 (278 to 319) |

- Read these as rough. The repeats differ by 10% to 55%. The slowest one with 4 workers ran while another heavy job was using
  the laptop; without it, that row's lowest numbers are 647 accepted and 224 handled.
- Messages are accepted faster than they are handled, so under full load the queue grows. More workers handle more, and make
  accepting slower, because both share one process.
- The sender, the server and MySQL were on the same laptop, with no network between them.

## The payment list

`npm run bench:list`

1,000,000 invented payments, 700,000 of them in one run. Milliseconds for one query, the middle one of 3 repeats:

| Query on the large run | No index | Index on time | Index on time and on order |
|---|---|---|---|
| First page | 2,002 | 8.7 | 8.7 |
| A page three quarters down | 1,791 | 9.3 | 9.3 |
| One order's payments, in the search | 1,694 | 61,369 | 1.2 |
| One order's other payments, on the story page | 1,611 | 4,993 | 0.5 |
| Payments with one kind of problem (2% of them) | 2,832 | 3,046 | 3,082 |

- The time index alone made finding one order much slower. MySQL chose it for its sorting and walked through the whole run.
  The second index fixed that, so the two were added together.
- Without an index, MySQL read and sorted all 700,000 payments for the first page. With it, it read 51. The script prints
  the plans.
- Filtering by problem didn't get faster.
- The two indexes take 106 MB beside a table of 161 MB. Handling one message, without the wait for the disk, went from 2.87 to
  3.31 ms.
- For a run of 2,000 payments the first page took 6.6 ms before and 5.6 ms after. The demo's runs have 1,000, so the index does
  little there.

## A crowd on the public page

These were one-off attacks by hand, on the laptop, before and after the limits were added. No script for them is in this repository.

| Attack | Before | After |
|---|---|---|
| 500 requests of 1 MB that never finish | the server used 589 MB of memory | 101 MB |
| 3,000 presses of the button that hang up | the next visitor waited 21 s | 0.4 s, then was asked to try again |
| 1,000 readers from one address during a demo run | the run failed | it finished in 21 s, 65 of 65 found |
| 200 or 1,000 readers, a new address for every request | not tried | the run still fails |
