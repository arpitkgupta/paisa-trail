-- Runs started from the public button. visitor is a keyed hash of the address, never the address itself.
-- result holds the simulator's score. Only the demo page reads it, never the matching.
CREATE TABLE demo_runs (
  run_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  visitor CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  state ENUM('running', 'done', 'failed') NOT NULL DEFAULT 'running',
  planted INT NULL,
  result JSON NULL,
  started_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  finished_at DATETIME(3) NULL,
  PRIMARY KEY (run_id),
  KEY demo_runs_of_visitor (visitor, started_at),
  KEY demo_runs_by_time (started_at),
  CONSTRAINT demo_runs_run FOREIGN KEY (run_id) REFERENCES runs (id) ON DELETE CASCADE
)
