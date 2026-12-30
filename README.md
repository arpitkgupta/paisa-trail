# Paisa Trail

**Your money left your account, but the order says "failed". Where is it?** Paisa Trail finds payments like that, shows
what went wrong, and follows each refund until it reaches the bank.

**Being built now.** There's no live version yet.

## Why it matters

Payment problems were the biggest group of complaints in a study published by the Reserve Bank of India in December 2026:
21.6% of the complaints it looked at. More than a fifth of those were about refunds for failed payments
([Business Today](https://www.businesstoday.in/personal-finance/story/failed-upi-payments-delayed-refunds-and-atm-disputes-what-an-rbi-study-reveals-about-banking-complaints-575616-2026-12-24)).

One payment is written down in three places: by the shop, by the payment company and by the bank. When a message between
them gets lost, the three stop agreeing, and someone has to work out by hand where the money is.

## What it will do

- **Find the problem:** compare the three records and pick out the payments that don't agree.
- **Explain it:** show one payment's story in order, with the step that went wrong.
- **Follow the refund:** say which refunds are on time and which are late.

You'll be able to try it without signing up: one button creates 1,000 payments, breaks some of them, and lets you watch the
system find them. All payments are simulated. No real money or bank data is used.

## More detail

[How it works inside](ARCHITECTURE.md)
