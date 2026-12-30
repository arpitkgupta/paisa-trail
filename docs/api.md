# API

The agreed shapes between the parts of Paisa Trail. This file changes before the code does.

**Not written yet.** It's step 0.5: messages, endpoints, errors, tables and payment states, each with an example.

Already decided:

- Money is a whole number of paise: `"amountPaise": 49900` is ₹499.00.
- Times are UTC in ISO 8601: `"2026-12-30T17:05:00Z"`.
- Every payment message has an `eventId` that stays the same when it's sent again.
- Errors have one shape: `{ "error": { "code": "...", "message": "..." } }`.
