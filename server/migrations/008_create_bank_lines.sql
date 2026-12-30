CREATE TABLE bank_lines (
  run_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  line_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  direction ENUM('debit', 'credit') NOT NULL,
  amount_paise BIGINT NOT NULL,
  bank_reference CHAR(12) CHARACTER SET ascii COLLATE ascii_bin NULL,
  posted_at DATETIME(3) NOT NULL,
  PRIMARY KEY (run_id, line_id),
  CONSTRAINT bank_lines_run FOREIGN KEY (run_id) REFERENCES runs (id) ON DELETE CASCADE,
  CONSTRAINT bank_lines_amount CHECK (amount_paise > 0)
)
