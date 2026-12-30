# How Paisa Trail works

For engineers. The [README](README.md) has the short version.

**Status:** the simulator, the intake API, the saved messages, the worker, the read API and the first two dashboard pages
are built and online. The money records and the matching are designed but not built yet.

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
again from every message saved for it, so the order they arrived in doesn't matter. The money records will be written in
the same transaction. Matching then compares payments with the bank statement and records
any problem it finds.

## Decisions

| Chosen | Instead of | Why | What it costs |
|---|---|---|---|
| Save the message first, process it later | Do the work before answering | A slow or failed step can't lose a message, and the sender gets a quick answer | The dashboard is slightly behind |
| Treat every message as a possible repeat, blocked by a unique key | Trusting each message to come once | Senders repeat a message when they don't hear back | Every message needs a stable id |
| MySQL table as the queue | Redis or Kafka | Message and work commit together, with one system to run | Lower top speed than a system made for queues |
| Workers sleep until a message is saved or a retry is due | Asking the database twice a second | An open connection keeps the free hosting awake, and its monthly allowance would run out | The API and the workers have to share one process |
| Work out a payment from all its messages each time | Change it step by step as messages come | Late and swapped messages give the same result | More reading for each message |
| Add money records, never edit them | One balance column | Every rupee can be traced, and mistakes stay visible | More rows, and totals must be added up |
| Leave an unclear match for a person | Pick the most likely one | A wrong match hides a real problem | Some manual work remains |
| Simulated payments with known answers | Real payment data | It's private, and only known answers let us measure what we miss | Real data will have cases we didn't think of |

## Limits

- It isn't connected to a real bank or payment company, and hasn't been tested on real payments.
- The simulator's problems are ones we chose. A good score on them doesn't prove the same score in real life.
