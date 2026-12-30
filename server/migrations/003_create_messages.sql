-- body is bytes, not text, so it stays exactly what the signature was checked on.
CREATE TABLE messages (
  id BIGINT NOT NULL AUTO_INCREMENT,
  run_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  event_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  payment_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  body BLOB NOT NULL,
  state ENUM('waiting', 'done', 'parked') NOT NULL DEFAULT 'waiting',
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  next_attempt_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  last_error VARCHAR(100) NULL,
  received_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  finished_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY messages_once (run_id, event_id),
  KEY messages_queue (state, next_attempt_at, id),
  KEY messages_of_payment (run_id, payment_id),
  CONSTRAINT messages_run FOREIGN KEY (run_id) REFERENCES runs (id) ON DELETE CASCADE
)
