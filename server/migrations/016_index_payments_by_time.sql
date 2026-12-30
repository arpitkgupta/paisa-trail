-- The payment list, newest first. docs/measurements.md has the times before and after.
CREATE INDEX payments_by_time ON payments (run_id, started_at, payment_id)
