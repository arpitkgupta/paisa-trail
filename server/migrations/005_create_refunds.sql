CREATE TABLE refunds (
  run_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  refund_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  payment_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  amount_paise BIGINT NOT NULL,
  bank_reference CHAR(12) CHARACTER SET ascii COLLATE ascii_bin NULL,
  status ENUM('created', 'failed', 'processed') NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (run_id, refund_id),
  KEY refunds_of_payment (run_id, payment_id),
  CONSTRAINT refunds_run FOREIGN KEY (run_id) REFERENCES runs (id) ON DELETE CASCADE,
  CONSTRAINT refunds_amount CHECK (amount_paise > 0)
)
