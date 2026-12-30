-- With the payment in the key, two payments that name the same refund each keep their own row. Before, the one whose
-- message came first got it, so the order of arrival changed the result.
ALTER TABLE refunds
  DROP PRIMARY KEY,
  DROP KEY refunds_of_payment,
  ADD PRIMARY KEY (run_id, payment_id, refund_id)
