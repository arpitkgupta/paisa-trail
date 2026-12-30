-- Comes before the index on time: without this one, MySQL would walk through that one to find an order's payments.
CREATE INDEX payments_of_order ON payments (run_id, order_id)
