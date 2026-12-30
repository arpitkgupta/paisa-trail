-- 'waiting' is also the queue: a worker takes a waiting run once all of its messages are handled.
ALTER TABLE runs
  ADD COLUMN refund_due_days TINYINT UNSIGNED NOT NULL DEFAULT 5,
  ADD COLUMN matching_state ENUM('not_run', 'waiting', 'done') NOT NULL DEFAULT 'not_run',
  ADD COLUMN matched_at DATETIME(3) NULL,
  ADD COLUMN money_at_risk_paise BIGINT NULL,
  ADD KEY runs_to_match (matching_state)
