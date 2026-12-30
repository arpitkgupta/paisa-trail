-- The orders, payments, refunds and bank lines a problem is about.
CREATE TABLE problem_records (
  run_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  problem_no INT NOT NULL,
  kind ENUM('order', 'payment', 'refund', 'line') NOT NULL,
  record_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  PRIMARY KEY (run_id, problem_no, kind, record_id),
  KEY problem_records_of (run_id, kind, record_id),
  CONSTRAINT problem_records_problem FOREIGN KEY (run_id, problem_no) REFERENCES problems (run_id, problem_no) ON DELETE CASCADE
)
