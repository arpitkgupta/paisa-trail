# How Paisa Trail works

For engineers. The [README](README.md) has the short version.

**Status:** everything described here is built and online.

## The problem in technical terms

Three systems record one payment, and they talk through messages that can arrive twice, late, out of order or never. The
receiver can also crash after doing half the work. Paisa Trail has to reach the same correct result in every case, and
notice when the three records can't all be true.

## Overview

```mermaid
flowchart LR
  S[Simulator] -- signed messages --> I[Intake API]
  S -- bank statement --> M[Matching]
  I --> E[(Saved messages)]
  E --> W[Worker]
  W --> L[(Payments and money records)]
  L --> M
  M --> P[(Problems and refunds)]
  P --> A[Read API] --> D[React dashboard]
```

The intake API checks a message's signature, saves it and answers. A worker picks it up later and works out the payment
again from every message saved for it, so the order they arrived in doesn't matter. It adds the money
records in the same transaction. When the sender asks for a check and no message is left waiting, a worker compares the
payments with the shop's orders and the bank's statement, and saves every problem it finds.

The button on the site starts the same simulator on the server, as a separate program. It gets the run's id, sends its
data through the signed intake API like any other sender, and afterwards reads the problems from the public API and compares
them with its answers. The server stores the score but never sees the answers.

The two Python tools work from outside too. One turns three invented bank file formats into bank lines and sends them to
the same intake API. The other scores a run again without sharing code with the simulator.

## When many people come at once

The host gives the server 512 MB of memory, and anyone can press the button. These limits keep one visitor from spoiling it
for the others:

- Page reads have 4 database connections of their own. Messages and workers use another 10.
- One visitor can ask 300 times in 10 seconds. After that the answer is a ready-made `429`, sent before any other work.
- A body over 16 KB is only taken in when fewer than 8 others are being read, and a request without a well-formed signature is refused
  before its body is read. Every request has 15 seconds to arrive.
- Two demo runs at a time, 5 an hour for one visitor, 60 a day for everyone, and at most 20 people waiting for an answer.
  Runs are removed after a day.
- The simulator has a memory limit and is stopped after 3 minutes.

A visitor is known by a keyed hash of their address, which is stored with the demo run and removed with it.

## Decisions

| Chosen | Instead of | Why | What it costs |
|---|---|---|---|
| Save the message first, process it later | Do the work before answering | A slow or failed step can't lose a message, and the sender gets a quick answer | The dashboard is slightly behind |
| Treat every message as a possible repeat, blocked by a unique key | Trusting each message to come once | Senders repeat a message when they don't hear back | Every message needs a stable id |
| MySQL table as the queue | Redis or Kafka | Message and work commit together, with one system to run | Lower top speed than a system made for queues |
| Workers sleep until a message is saved or a retry is due | Asking the database twice a second | An open connection keeps the free hosting awake, and its monthly allowance would run out | The API and the workers have to share one process |
| Work out a payment from all its messages each time | Change it step by step as messages come | Late and swapped messages give the same result | More reading for each message |
| Add money records, never edit them | One balance column | Every rupee can be traced, and mistakes stay visible | More rows, and totals must be added up |
| Compare a run's records all at once, when asked | Update the matches as each record arrives | The result can't depend on the order, and a new check replaces the old one as a whole | Nothing is flagged until a check runs, and new records for that run wait while it does |
| Run the simulator as a separate program | Calling it inside the server | The matching can't see the answers, and a crash in it can't stop the server | About 90 MB more memory while it runs |
| Keep the demo's limits in MySQL, behind a named lock | Counting in the server's memory | They survive a restart, and two presses at once can't both take the last place | Presses are handled one after another |
| Two indexes for the payment list, the order index first | Only the index the list needs | With only that one, MySQL walked through the whole run to find one order's payments | Handling a message took 15% longer in our test |
| Leave an unclear match for a person | Pick the most likely one | A wrong match hides a real problem | Some manual work remains |
| Simulated payments with known answers | Real payment data | It's private, and only known answers let us measure what we miss | Real data will have cases we didn't think of |

## Limits

- It isn't connected to a real bank or payment company, and hasn't been tested on real payments.
- The simulator's problems are ones we chose. A good score on them doesn't prove the same score in real life.
- The simulator and the matching follow the same written rules. A mistake in the rules themselves wouldn't show in the score.
- Our code never edits or deletes a money record, but the database doesn't forbid it. `npm run check-money` finds records that
  don't add up.
- The crash test kills our programs, never MySQL or the computer. It says nothing about a power cut.
- A flood of requests from hundreds of addresses at once can still make a demo run fail. Stopping that needs protection in
  front of the server.
- Someone with a large block of IPv6 addresses can use up the day's 60 demo runs. People behind one shared address share one
  visitor's limits.
- The API and the workers share one process, so they slow each other down under load. [Measurements](docs/measurements.md) shows how much.
- On a run with hundreds of thousands of payments, filtering the list by problem takes seconds. A demo run has 1,000.
