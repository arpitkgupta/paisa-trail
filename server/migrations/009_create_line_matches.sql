-- Which payment a bank line belongs to. Apart from bank_lines, because this is our conclusion and that is the bank's record.
CREATE TABLE line_matches (
  run_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  line_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  payment_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  refund_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL,
  matched_by ENUM('reference', 'amount_and_time') NOT NULL,
  PRIMARY KEY (run_id, line_id),
  KEY line_matches_of_payment (run_id, payment_id),
  CONSTRAINT line_matches_line FOREIGN KEY (run_id, line_id) REFERENCES bank_lines (run_id, line_id) ON DELETE CASCADE
)
