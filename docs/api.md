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
| 404 | `NOT_FOUND` | nothing is at this address |
| 413 | `BODY_TOO_LARGE` | the body is over the limit |
| 500 | `SERVER_ERROR` | our mistake; the details go to the log, not to the answer |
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

The checks happen in this order: size, signature, JSON, fields, run. Nothing in the body is read before the signature matches.

### `POST /feeds/runs`: start a run

Limit 16 KB. `label` is 1 to 100 characters.

```json
{ "label": "seed 42", "asOf": "2026-12-30T00:00:00.000Z" }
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

A message whose `eventId` this run already has gets the same `200` with `"duplicate": true`. The first one is kept.
The sender should send again, with the same `eventId`, after anything that isn't a `2xx` or a `4xx`.

### `POST /feeds/bank-lines`: the bank's statement

**Phase 2. Not built yet**; the simulator already makes the data in this shape. Limit 1 MB, and 1 to 500 lines.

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

- `matching.state` is `not_run` or `done`. **Until phase 2 it's always `not_run`**: then `finishedAt` and `moneyAtRiskPaise`
  are `null` and `problems` is `[]`. The page must say "not checked yet", not "no problems".
- When it's `done`, all six codes are there in this order, also with a count of 0.
- An amount for a code is the money in question: the whole payment, debit or refund; for `DOUBLE_DEBIT` only the extra
  debit; for `AMOUNT_MISMATCH` only the difference.
- `moneyAtRiskPaise` counts a payment once, at its largest problem, so it can be less than the amounts added up.

### `GET /api/runs/:runId/payments`

| Query | Meaning |
|---|---|
| `status` | `created`, `failed` or `paid` |
| `problem` | one of the six codes. Until phase 2 it finds nothing |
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
- `nextCursor` is `null` on the last page. Treat it as text with no meaning. While messages are still arriving, a payment can
  move between pages.

### One payment's story

Phase 2. Agreed here before step 2.C1 starts.

## Addresses on the page

| Address | Shows |
|---|---|
| `/` | what this is; no run is open |
| `/runs/:runId` | the summary |
| `/runs/:runId/payments?status=&problem=&q=` | the payment list; the filters are the same words as above |

## Tables

The files in `server/migrations/` are the exact version.

| Table | One row is | Key |
|---|---|---|
| `runs` | one run | `id` |
| `orders` | one shop order | `run_id, order_id` |
| `messages` | one message, exactly as it came, and its place in the queue | `id`; unique `run_id, event_id` |
| `payments` | one payment, rebuilt from its messages | `run_id, payment_id` |
| `refunds` | one refund, rebuilt from its messages | `run_id, payment_id, refund_id` |

Deleting a run deletes everything in it. A payment can arrive before its order, so nothing in the database forces the order to
exist. Bank lines, money records and problems get their tables in phase 2.
