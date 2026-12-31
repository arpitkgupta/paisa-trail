# API

The agreed shapes between the parts of Paisa Trail. This file changes before the code does.

Everything here is simulated: the shop, the payment company, the bank and the people.

## Basics

- **Money** is a whole number of paise: `"amountPaise": 49900` is ₹499.00. An amount is from 1 to 1,000,000,000 (₹1 crore).
- **Times** are UTC in ISO 8601. We send milliseconds, `"2026-12-30T17:05:00.000Z"`, and accept times without them.
- **Ids** have a prefix, then 6 to 32 letters or digits: `run_`, `evt_`, `ord_`, `pay_`, `rfd_`, `line_`. Capital and small
  letters are different.
- **A field we don't know** is ignored. A field that is missing or has the wrong type is refused.
- **A field with no value** is `null`, never left out.

### Errors

Every error has one shape. `message` is safe to show on the page.

```json
{ "error": { "code": "RUN_NOT_FOUND", "message": "This run doesn't exist or has been removed." } }
```

| Status | Code | When |
|---|---|---|
| 400 | `INVALID_JSON` | the body isn't JSON |
| 400 | `INVALID_MESSAGE` | a field is missing or wrong; the message names the field |
| 400 | `INVALID_QUERY` | a filter, `limit` or `cursor` is wrong; the message names it |
| 401 | `BAD_SIGNATURE` | the signature is missing or doesn't match |
| 404 | `RUN_NOT_FOUND` | no run has this id |
| 404 | `PAYMENT_NOT_FOUND` | this run has no payment with this id |
| 404 | `NOT_FOUND` | nothing is at this address |
| 409 | `ALREADY_RUNNING` | this visitor's demo run isn't finished; `runId` is beside `code` |
| 413 | `BODY_TOO_LARGE` | the body is over the limit |
| 429 | `TOO_MANY_REQUESTS` | this visitor asked more than 300 times in 10 seconds; `Retry-After` says when to go on |
| 429 | `TOO_MANY_RUNS` | a limit of the demo is reached; `Retry-After` and the message say when to try again |
| 500 | `SERVER_ERROR` | our mistake; the details go to the log, not to the answer |
| 503 | `SERVER_BUSY` | too many large bodies or page requests at once; try again after `Retry-After` seconds |
| 503 | `DATABASE_DOWN` | the database isn't answering; send it again later |

## Runs

All data belongs to a **run**: one set of simulated payments. The run's id is long and random, and knowing it is the only
way to see that run. There is no endpoint that lists runs.

A run has a clock, `asOf`: the moment its records are judged at. "Is this refund late?" is asked at `asOf`, not at the
laptop's time, so the same data always gives the same result.

## Signed endpoints

The simulator calls these. Each request carries the HMAC-SHA256 of the **exact bytes of the body**, made with
`WEBHOOK_SECRET`, as 64 small hexadecimal letters and digits:

```
Content-Type: application/json
X-Signature: sha256=<hex>
```

The checks happen in this order: is there a signature in the right form, size, signature, JSON, fields, run. Nothing in the body
is looked at before the signature matches. At most 8 bodies over 16 KB are taken in at once, and every request has 15 seconds to arrive.

### `POST /feeds/runs`: start a run

Limit 16 KB. `label` is 1 to 100 characters. `refundDueDays` is a whole number from 1 to 30, and may be left out: then it's 5.

```json
{ "label": "seed 42", "asOf": "2026-12-30T00:00:00.000Z", "refundDueDays": 5 }
```

`201`:

```json
{ "runId": "run_5f0c1d9e7a3b48c2a6d4e8f01b2c3d4e" }
```

### `POST /feeds/orders`: the shop's records

Limit 1 MB, and 1 to 500 orders.

```json
{
  "runId": "run_5f0c1d9e7a3b48c2a6d4e8f01b2c3d4e",
  "orders": [
    {
      "orderId": "ord_7Kd02mQx",
      "amountPaise": 49900,
      "status": "failed",
      "createdAt": "2026-12-28T09:14:02.000Z",
      "updatedAt": "2026-12-28T09:19:02.000Z"
    }
  ]
}
```

`status` is what the shop believes: `pending`, `paid` or `failed`. Sending an order again is safe: the one with the later
`updatedAt` is kept, and when they're equal nothing changes. The whole batch is saved or none of it.

`200`: `{ "received": 1 }`

### `POST /webhooks/payments`: the payment company's messages

One message per request. Limit 16 KB.

```json
{
  "eventId": "evt_Qm81LzT4",
  "runId": "run_5f0c1d9e7a3b48c2a6d4e8f01b2c3d4e",
  "type": "payment.paid",
  "occurredAt": "2026-12-28T09:14:31.000Z",
  "payment": {
    "paymentId": "pay_9sXb3Rk1",
    "orderId": "ord_7Kd02mQx",
    "amountPaise": 49900,
    "method": "upi",
    "bankReference": "636312345678"
  },
  "refund": null
}
```

| Field | Rule |
|---|---|
| `eventId` | stays the same when the message is sent again |
| `type` | one of the six below |
| `occurredAt` | when it happened at the payment company, not when it was sent |
| `payment` | always there, also on refund messages |
| `payment.method` | `upi`, `card` or `netbanking` |
| `payment.bankReference` | 12 digits as text, or `null` when the payment company doesn't have it |
| `refund` | an object on the three refund types, otherwise `null` |

A refund message has the same fields, with this in `refund`:

```json
{ "refundId": "rfd_Ha20cVn7", "amountPaise": 49900, "bankReference": null }
```

| Type | Meaning |
|---|---|
| `payment.created` | the customer started paying |
| `payment.paid` | the payment company says it's paid |
| `payment.failed` | the payment company says it failed |
| `refund.created` | a refund was asked for |
| `refund.processed` | the payment company says it sent the refund |
| `refund.failed` | the refund didn't go through |

`200`, only after the message is saved:

```json
{ "received": true, "duplicate": false }
```

A message whose `eventId` this run already has gets the same `200` with `"duplicate": true`. The first one is kept. If the
second says something else, its event id goes to the log.
The sender should send again, with the same `eventId`, after anything that isn't a `2xx` or a `4xx`.

### `POST /feeds/bank-lines`: the bank's statement

Limit 1 MB, and 1 to 500 lines.

```json
{
  "runId": "run_5f0c1d9e7a3b48c2a6d4e8f01b2c3d4e",
  "lines": [
    {
      "lineId": "line_c4Wn8Zp2",
      "direction": "debit",
      "amountPaise": 49900,
      "bankReference": "636312345678",
      "postedAt": "2026-12-28T09:14:30.000Z"
    }
  ]
}
```

One statement covers every customer, which real statements don't. `debit` means money left a customer's account; `credit`
means it came back. `bankReference` may be `null`. The line doesn't say which payment it belongs to: that's what matching
has to work out.

A line never changes, so when a `lineId` comes again the first one is kept. The whole batch is saved or none of it.

`200`: `{ "received": 1 }`

### `POST /feeds/check`: compare the records

Limit 16 KB. Asks for the run's three records to be compared. Send it after everything else.

```json
{ "runId": "run_5f0c1d9e7a3b48c2a6d4e8f01b2c3d4e" }
```

`202`: `{ "accepted": true }`

The check starts once none of the run's messages is `waiting`; `parked` ones don't hold it up. Asking again is safe: the
old result is replaced as a whole. If the check itself fails twice, the run goes back to `not_run`. Records sent after the check aren't in its result, so ask again after sending more.

## Payment states

A payment's row is **rebuilt from all of its saved messages** each time one is handled. Nothing depends on which message came
last, so the order of arrival can't change the result.

| Payment status | Rule |
|---|---|
| `paid` | there is a `payment.paid` message |
| `failed` | otherwise, there is a `payment.failed` message |
| `created` | otherwise |

So `created → failed → paid` can happen, because a payment company does sometimes report success after a failure. `paid` never
goes back.

| Refund status | Rule |
|---|---|
| `processed` | there is a `refund.processed` message |
| `failed` | otherwise, there is a `refund.failed` message |
| `created` | otherwise |

- **Details** (order, amount, method, reference) come from the message that decided the status. If several could have, the
  latest `occurredAt` wins, then the largest `eventId`. A refund message's `payment` part is used only when the payment has no
  message of its own; its status is then `created`.
- `startedAt` is the earliest `occurredAt` of the payment's messages, `updatedAt` the latest. Refund messages count.
- A refund's `createdAt` and `updatedAt` are the same two things for that refund's messages.
- A refund belongs to the payment in its message. If two payments name the same `refundId`, each has its own refund.
- A refund can belong to a failed payment: that's how money taken by mistake comes back.

## Handling saved messages

A saved message is `waiting`, `done` or `parked`.

A worker takes one waiting message with `FOR UPDATE SKIP LOCKED`, updates the payment and marks the message `done`, all in one
transaction. If the worker dies, MySQL undoes the transaction and the message is still `waiting`.

If handling fails, the message waits 1, 5, 25 and then 125 seconds before the next tries. After the fifth failure it's `parked`
for a person to look at. `last_error` holds an error code, never the message's content.

Two workers can hold two messages of one payment. Each must lock the payment's row **before** reading its messages, and use
`READ COMMITTED`: with MySQL's default, the second worker would read an old copy that misses what the first one just saw.

## Endpoints for the page

No signature and no login. They only read. A run id in the wrong format gets `404 RUN_NOT_FOUND`, like an unknown one.

### `GET /api/health`

`200`: `{ "status": "ok", "database": "up" }`, or `503 DATABASE_DOWN`.

### `GET /api/runs/:runId/summary`

```json
{
  "runId": "run_5f0c1d9e7a3b48c2a6d4e8f01b2c3d4e",
  "label": "seed 42",
  "asOf": "2026-12-30T00:00:00.000Z",
  "createdAt": "2026-12-30T17:05:00.000Z",
  "messages": { "waiting": 0, "done": 2310, "parked": 0 },
  "payments": {
    "count": 1000,
    "amountPaise": 187250000,
    "byStatus": {
      "created": { "count": 12, "amountPaise": 1890000 },
      "failed": { "count": 121, "amountPaise": 20360000 },
      "paid": { "count": 867, "amountPaise": 165000000 }
    }
  },
  "matching": { "state": "done", "finishedAt": "2026-12-30T17:05:09.000Z" },
  "moneyAtRiskPaise": 7420000,
  "problems": [
    { "code": "DEBITED_NOT_CONFIRMED", "count": 18, "amountPaise": 3310000 },
    { "code": "CONFIRMED_NOT_SETTLED", "count": 9, "amountPaise": 1640000 },
    { "code": "DOUBLE_DEBIT", "count": 5, "amountPaise": 890000 },
    { "code": "AMOUNT_MISMATCH", "count": 6, "amountPaise": 120000 },
    { "code": "REFUND_LATE", "count": 7, "amountPaise": 1310000 },
    { "code": "UNMATCHED", "count": 2, "amountPaise": 150000 }
  ]
}
```

- `matching.state` is `not_run`, `waiting` (asked for, not finished) or `done`. Until it's `done`, `finishedAt` and
  `moneyAtRiskPaise` are `null` and `problems` is `[]`. The page must say "not checked yet", not "no problems".
- When it's `done`, all six codes are there in this order, also with a count of 0.
- An amount for a code is the money in question: the whole payment, debit or refund; for `DOUBLE_DEBIT` only the extra
  debit; for `AMOUNT_MISMATCH` only the difference.
- `moneyAtRiskPaise` counts an order once, so it can be less than the amounts added up. "The six problems" has the rule.

### `GET /api/runs/:runId/payments`

| Query | Meaning |
|---|---|
| `status` | `created`, `failed` or `paid` |
| `problem` | one of the six codes: payments that a problem of this kind names |
| `q` | a whole payment id or order id |
| `limit` | 1 to 100, normally 50 |
| `cursor` | `nextCursor` from the page before |

An empty value is the same as leaving it out. Newest `startedAt` first, then `paymentId` from large to small.

```json
{
  "payments": [
    {
      "paymentId": "pay_9sXb3Rk1",
      "orderId": "ord_7Kd02mQx",
      "amountPaise": 49900,
      "method": "upi",
      "status": "failed",
      "orderStatus": "failed",
      "refundStatus": "created",
      "problems": ["DEBITED_NOT_CONFIRMED"],
      "startedAt": "2026-12-28T09:14:02.000Z",
      "updatedAt": "2026-12-28T09:20:11.000Z"
    }
  ],
  "nextCursor": "eyJzdGFydGVkQXQiOiIuLi4ifQ"
}
```

- `orderStatus` is `null` when the shop has no such order. `refundStatus` is `null` when there's no refund; with several, it's
  the one with the latest `createdAt`, then the largest `refundId`.
- `problems` has each code once, in the order of the six codes.
- `nextCursor` is `null` on the last page. Treat it as text with no meaning. While messages are still arriving, a payment can
  move between pages.

### `GET /api/runs/:runId/problems`

What the check found, with the reason in a sentence. `code` is one of the six and may be left out; `limit` and `cursor` work
as for payments. The order is the same every time.

```json
{
  "problems": [
    {
      "code": "UNMATCHED",
      "amountPaise": 49900,
      "reason": "The bank took ₹499.00, and two payments fit it equally well, so a person has to decide.",
      "orderIds": ["ord_7Kd02mQx", "ord_Zt5bN1we"],
      "paymentIds": ["pay_9sXb3Rk1", "pay_Lm20aQe7"],
      "refundIds": [],
      "lines": [
        { "lineId": "line_c4Wn8Zp2", "direction": "debit", "amountPaise": 49900, "bankReference": null, "postedAt": "2026-12-28T09:14:30.000Z" }
      ]
    }
  ],
  "nextCursor": null
}
```

An `UNMATCHED` line can have no payment at all, so it can be missing from the payment list. This is where it's always found.

### `GET /api/runs/:runId/payments/:paymentId`: one payment's story

`404 PAYMENT_NOT_FOUND` when the run has no such payment.

```json
{
  "runId": "run_5f0c1d9e7a3b48c2a6d4e8f01b2c3d4e",
  "asOf": "2026-12-30T00:00:00.000Z",
  "matchingState": "done",
  "payment": { "paymentId": "pay_9sXb3Rk1", "bankReference": null },
  "problems": [],
  "refunds": [
    {
      "refundId": "rfd_Ha20cVn7",
      "amountPaise": 49900,
      "status": "created",
      "bankReference": null,
      "createdAt": "2026-12-28T10:00:00.000Z",
      "updatedAt": "2026-12-28T10:00:00.000Z",
      "dueAt": "2027-01-02T10:00:00.000Z",
      "arrivedAt": null
    }
  ],
  "otherPaymentIds": ["pay_Lm20aQe7"],
  "events": [
    {
      "at": "2026-12-28T09:14:30.000Z",
      "source": "bank",
      "type": "bank.debit",
      "amountPaise": 49900,
      "refundId": null,
      "lineId": "line_c4Wn8Zp2",
      "matchedBy": "amount_and_time",
      "missing": false
    }
  ],
  "movements": [
    {
      "at": "2026-12-28T10:00:03.000Z",
      "cause": "refund.created",
      "refundId": "rfd_Ha20cVn7",
      "entries": [
        { "account": "payment_company", "amountPaise": -49900 },
        { "account": "on_the_way_back", "amountPaise": 49900 }
      ]
    }
  ]
}
```

- `payment` has every field of the payment list, and `bankReference`. (Shortened above.)
- `problems` are the ones that name this payment, in the shape of `/problems`.
- `otherPaymentIds` are the other tries for the same order.
- `movements` are in the order they were added; `at` is when we recorded them. In `entries` the minus side comes first.
- Until `matchingState` is `done`, nothing from an earlier check is shown: no problems, no bank events, no missing events, and
  `arrivedAt` is `null`. The payment list and `/problems` do the same.
- `arrivedAt` is the first credit, also when it's only a part. `refunds` go by `createdAt`, `otherPaymentIds` by `startedAt`.
- `events` are sorted by `at`, then in the order of this table, then by id. An order event has `refundId` and `lineId` `null`.

| `type` | `source` | `at` |
|---|---|---|
| `order.created` | `shop` | the order's `createdAt` |
| the six message types | `payment_company` | `occurredAt`; every saved message once, also ones still waiting |
| `bank.debit`, `bank.credit` | `bank` | `postedAt` of a line matched to this payment or its refunds |
| `order.pending`, `order.paid`, `order.failed` | `shop` | the order's `updatedAt`, with the status it has now |

`matchedBy` is `reference` or `amount_and_time` on bank events, otherwise `null`. **The gap** is an event with `"missing": true`:
something that should have happened and didn't. Its amount is what was expected. It has no `lineId`, and there is at most one for each problem:

| Problem | The missing event | `at` |
|---|---|---|
| `DEBITED_NOT_CONFIRMED` | `order.paid` | the debit's `postedAt` |
| `CONFIRMED_NOT_SETTLED` | `bank.debit` | `occurredAt` of the `payment.paid` message that decided the status |
| `REFUND_LATE` | `bank.credit`, with the `refundId` | the refund's `dueAt` |

## Money records

Every movement of money is one row in `movements` with two or more rows in `entries` that add up to zero. They follow what
the payment company **says**; the bank statement is compared with it separately.

| Now | The money is with |
|---|---|
| the payment is `paid` | `payment_company`, and minus the same amount at `customer` |
| a refund is `created` | `on_the_way_back`, and minus the same amount at `payment_company` |
| a refund is `processed` | `customer`, and minus the same amount at `payment_company` |
| a refund is `failed`, or the payment isn't `paid` | no movement: it adds up to nothing |

After a payment is rebuilt, the worker compares where its money should be with what the entries add up to, and adds the
difference as a new movement, in the same transaction. If there's no difference it adds nothing. So a repeated message adds
nothing, the final totals don't depend on the order of arrival, and a correction is a new row that leaves the old one in place.
`cause` is the status that made the movement, and `message_id` the message being handled.

## Matching

One line belongs to at most one payment; a payment can have several lines. A debit is compared with payments, a credit with
refunds.

1. **By reference.** Exactly one payment (or refund) has the line's `bankReference`: it's that one, whatever the amount. If
   several have it, the line stays unmatched and names them.
2. **By amount and time**, for lines still left. A payment or refund fits when it has no line yet, the amounts are equal, and
   the line and it don't both have a reference. A debit must be posted between 5 minutes before the payment's `startedAt` and
   24 hours after. A credit must be posted after the refund's `createdAt`. The two are matched only when the record is the
   only one that fits the line **and** the line is the only one that fits the record.
3. **What's left is `UNMATCHED`**, naming every payment that fits. We never guess.

A refund is **late** when `asOf` is after its `createdAt` plus `refundDueDays` times 24 hours, and no credit is matched to it.
At exactly that moment it isn't late. A `failed` refund is skipped when a newer refund for the same payment exists.

The normal 5 days is our setting, not a law for every refund. It copies the "T + 5 days" in which the Reserve Bank of India wants money
returned when an account was debited and the shop got no confirmation
([circular of 20 September 2019](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=11693&Mode=0)). That circular counts
calendar dates and is about failed payments. It doesn't cover refunds for payments that worked.

### The six problems

| Code | Raised when | Amount |
|---|---|---|
| `DEBITED_NOT_CONFIRMED` | a payment has a debit, its order isn't `paid` (or doesn't exist), and less came back than was taken | what hasn't come back |
| `CONFIRMED_NOT_SETTLED` | the payment is `paid` and has no debit, and no unmatched debit names it | the payment |
| `DOUBLE_DEBIT` | an order's payments have two or more debits, and more was kept than one debit (or anything at all, when the order isn't `paid`) | what was kept too much |
| `AMOUNT_MISMATCH` | the order, the payment and its debit don't show one amount, for a payment that is `paid` or has a debit; or a refund and its credit differ | the largest less the smallest |
| `REFUND_LATE` | a refund is late, as above, and no unmatched credit names it | the refund |
| `UNMATCHED` | a bank line has no match | the line |

- For `DOUBLE_DEBIT` the debit the shop may keep is the earliest on a `paid` payment, or the earliest of all when none is paid.
  Money that came back counts for the whole order, whichever of the payments it was refunded for. It gives one problem per order, naming every debited payment. That order gets no `DEBITED_NOT_CONFIRMED` as well.
- "Came back" means credits in the bank matched to that payment's refunds. A refund that's only asked for or sent doesn't count.
- One payment can have several problems. A problem names the order, payments, refunds and lines it's about.
- `moneyAtRiskPaise` counts an order once, at its largest problem, plus every `UNMATCHED` line.

## The public demo

Anyone can press the button, so these two need no signature, and the limits below protect the database.

### `POST /api/demo/runs`: make 1,000 payments, some of them broken

Limit 1 KB. The body is `{}`, sent as `application/json`. There is nothing to choose.

`201`: `{ "runId": "run_5f0c1d9e7a3b48c2a6d4e8f01b2c3d4e" }`

The server makes the run and starts the simulator as a separate process. The simulator sends its records to the same signed
endpoints as always, over HTTP, asks for the check and compares what was found with its own answers. The server only gets the
score, after the check is done. The matching never reads it.

| Limit | Value |
|---|---|
| one visitor | 1 run at a time, 5 in an hour |
| everyone together | 2 runs at a time, 60 in 24 hours |
| a demo run is kept | 24 hours. Older ones are removed when a new one starts |
| waiting for an answer | 20 visitors. The next one gets `429` straight away |
| one demo run | 1,000 payments, and 3 minutes before it's stopped and marked `failed` |

A visitor is a keyed hash of the internet address. The address itself is never saved or logged. People behind one address
share a limit. The limits are checked and the run is added in one step, so pressing the button many times at once can't get past them.
Behind a host's proxy, `VISITOR_ADDRESS_HEADER` names the header that holds the visitor's address. Without it no header is believed.
A run still `running` when the server starts, or after 3 minutes, is marked `failed`.

### `GET /api/demo/runs/:runId`

`404 RUN_NOT_FOUND` when it isn't a demo run.

```json
{
  "runId": "run_5f0c1d9e7a3b48c2a6d4e8f01b2c3d4e",
  "state": "done",
  "startedAt": "2026-12-30T17:05:00.000Z",
  "finishedAt": "2026-12-30T17:05:19.000Z",
  "removedAt": "2026-12-31T17:05:00.000Z",
  "planted": 65,
  "score": { "found": 65, "missed": 0, "falseAlarms": 0 }
}
```

`planted` is `null` until the simulator has made its data. `score` and `finishedAt` are `null` until the state isn't `running`; a
`failed` run has no score. A problem reported with a wrong amount or id counts as one missed and one false alarm.

## Addresses on the page

| Address | Shows |
|---|---|
| `/` | what this is, and the button |
| `/demo/:runId` | the demo run live, then what was found |
| `/runs/:runId` | the summary |
| `/runs/:runId/payments?status=&problem=&q=` | the payment list; the filters are the same words as above |
| `/runs/:runId/payments/:paymentId` | one payment's story; one with a problem also leads to a case of the next kind |
| `/runs/:runId/unmatched` | bank lines nobody could place; the page calls them bank entries |

## Tables

The files in `server/migrations/` are the exact version.

| Table | One row is | Key |
|---|---|---|
| `runs` | one run | `id` |
| `orders` | one shop order | `run_id, order_id` |
| `messages` | one message, exactly as it came, and its place in the queue | `id`; unique `run_id, event_id` |
| `payments` | one payment, rebuilt from its messages | `run_id, payment_id` |
| `refunds` | one refund, rebuilt from its messages | `run_id, payment_id, refund_id` |
| `bank_lines` | one line of the bank's statement | `run_id, line_id` |
| `line_matches` | which payment or refund a line belongs to | `run_id, line_id` |
| `problems` | one problem the check found | `run_id, problem_no` |
| `problem_records` | one order, payment, refund or line a problem is about | `run_id, problem_no, kind, record_id` |
| `movements` | one movement of money | `id`; unique `message_id, refund_id` |
| `entries` | one side of a movement | `movement_id, account` |
| `demo_runs` | one run started from the public button | `run_id` |

Deleting a run deletes everything in it. A payment can arrive before its order, so nothing in the database forces the order to
exist.
