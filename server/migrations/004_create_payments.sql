-- The list's sorting has no index yet on purpose: step 3.B3 measures the page before and after adding one.
CREATE TABLE payments (
  run_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  payment_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  order_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  amount_paise BIGINT NOT NULL,
  method ENUM('upi', 'card', 'netbanking') NOT NULL,
  bank_reference CHAR(12) CHARACTER SET ascii COLLATE ascii_bin NULL,
  status ENUM('created', 'failed', 'paid') NOT NULL,
  started_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (run_id, payment_id),
  CONSTRAINT payments_run FOREIGN KEY (run_id) REFERENCES runs (id) ON DELETE CASCADE,
  CONSTRAINT payments_amount CHECK (amount_paise > 0)
)
