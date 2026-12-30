-- One movement of money, and the message that caused it. Rows are added, never edited or deleted, except with their run.
-- refund_id is '' for the payment itself: a unique key would allow NULL any number of times.
CREATE TABLE movements (
  id BIGINT NOT NULL AUTO_INCREMENT,
  run_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  payment_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  refund_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT '',
  message_id BIGINT NOT NULL,
  cause ENUM('payment.paid', 'refund.created', 'refund.processed', 'refund.failed') NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY movements_once (message_id, refund_id),
  KEY movements_of_payment (run_id, payment_id, refund_id),
  CONSTRAINT movements_run FOREIGN KEY (run_id) REFERENCES runs (id) ON DELETE CASCADE
)
