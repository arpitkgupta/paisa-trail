# Paisa Trail

[![Live demo](https://img.shields.io/badge/live_demo-open-0f5c55)](https://web-production-c22ceb7b.up.railway.app)
![React](https://img.shields.io/badge/React-19-555)
![Node.js](https://img.shields.io/badge/Node.js-24-555)
![Express](https://img.shields.io/badge/Express-5-555)
![MySQL](https://img.shields.io/badge/MySQL-8-555)
![Python](https://img.shields.io/badge/Python-3-555)

**Your money left your account, but the order says "failed". Where is it?** Paisa Trail finds payments like that, shows
what went wrong, and follows each refund until it reaches the bank.

An early version is online: https://web-production-c22ceb7b.up.railway.app. It compares the three
records, names each problem and tells the story of any payment. A button that lets you start your own run is being built now.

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

- Compare the three records and pick out the payments that don't agree.
- Show one payment's story in order, with the step that went wrong.
- Say which refunds are on time and which are late.

All payments are simulated. No real money or bank data is used.

## Does it work?

In 10 test runs with 10,000 simulated payments, it found all 650 problems that were planted, with no false alarms. The
problems were planted by our own simulator, so this shows that the rules work as written, not that every real-life case is
covered. To repeat it, start the app and run `node sim/src/cli.js score --seeds 1-10`.

## More detail

[How it works inside](ARCHITECTURE.md), and [how to run it on your own computer](docs/setup.md).
