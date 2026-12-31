# Paisa Trail

[![Live demo](https://img.shields.io/badge/live_demo-open-0f5c55)](https://web-production-c22ceb7b.up.railway.app)
[![Tests](https://github.com/arpitkgupta/paisa-trail/actions/workflows/checks.yml/badge.svg)](https://github.com/arpitkgupta/paisa-trail/actions/workflows/checks.yml)
![React](https://img.shields.io/badge/React-19-555)
![Node.js and Express](https://img.shields.io/badge/Node.js-Express-555)
![MySQL](https://img.shields.io/badge/MySQL-8-555)
![Python](https://img.shields.io/badge/Python-3-555)

**Your money left your account, but the order says "failed". Where is it?** Paisa Trail finds payments like that, shows
what went wrong, and follows each refund until it reaches the bank.

**[Try it](https://web-production-c22ceb7b.up.railway.app)**: press the button, and a new set of 1,000 simulated payments is made, some
of them broken on purpose. In about half a minute you see what the site found, checked against what was really broken.

![The result of one run: the money that doesn't add up, and a red mark for each of the 65 problems, in six kinds](docs/images/result.png)

| Built with | Used for |
|---|---|
| React | the dashboard, and the page that tells one payment's story |
| Node.js, Express | receiving signed payment messages, and the API behind the dashboard |
| MySQL | the message queue, transactions and money records |
| Python | reading three messy bank file formats, and scoring the results a second time |

## Why it matters

Payment problems were the biggest group of complaints in a study published by the Reserve Bank of India in December 2026:
21.6% of the complaints it looked at. More than a fifth of those were about refunds for failed payments
([Business Today](https://www.businesstoday.in/personal-finance/story/failed-upi-payments-delayed-refunds-and-atm-disputes-what-an-rbi-study-reveals-about-banking-complaints-575616-2026-12-24)).

One payment is written down in three places: by the shop, by the payment company and by the bank. When a message between
them gets lost, the three stop agreeing, and someone has to work out by hand where the money is.

## What it does

- It compares the three records and picks out the payments that don't agree.
- It draws how far the money got, and shows the payment's story in order with the step that went wrong.
- It says which refunds are on time and which are late.
- When an entry on the bank's statement could belong to two payments, it says so and leaves the choice to a person.

All payments are simulated. No real money or bank data is used.

![One payment's story: the money left the account and stopped after the bank, and the shop's order failed](docs/images/story.png)

## Does it work?

| Question | Result |
|---|---|
| Does it find the problems? | All 650 that were planted in 10 runs of 1,000 payments, with no false alarms |
| Does a crash lose or double any money? | No, in 3 runs where the server and its worker were killed at 45 moments each |
| How fast is it? | It accepted about 680 payment messages a second and handled about 230, with everything on the laptop |

These were measured on one laptop with simulated payments. The problems were planted by our own simulator, so the first
row shows that the rules work as written, not that every real-life case is covered.
[How each number was measured](docs/measurements.md), and how to repeat it.

## More detail

[How it works inside](ARCHITECTURE.md), and [how to run it on your own computer](docs/setup.md).

The site's font is [Anek Latin](https://github.com/EkType/Anek) by Ek Type, under the SIL Open Font License.
