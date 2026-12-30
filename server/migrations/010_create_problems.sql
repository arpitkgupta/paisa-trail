CREATE TABLE problems (
  run_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  problem_no INT NOT NULL,
  code ENUM('DEBITED_NOT_CONFIRMED', 'CONFIRMED_NOT_SETTLED', 'DOUBLE_DEBIT', 'AMOUNT_MISMATCH', 'REFUND_LATE', 'UNMATCHED') NOT NULL,
  amount_paise BIGINT NOT NULL,
  reason VARCHAR(500) NOT NULL,
  PRIMARY KEY (run_id, problem_no),
  KEY problems_of_code (run_id, code, problem_no),
  CONSTRAINT problems_run FOREIGN KEY (run_id) REFERENCES runs (id) ON DELETE CASCADE,
  CONSTRAINT problems_amount CHECK (amount_paise > 0)
)
