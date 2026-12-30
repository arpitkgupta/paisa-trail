-- The sides of a movement. They add up to zero: minus where the money left, plus where it went.
CREATE TABLE entries (
  movement_id BIGINT NOT NULL,
  account ENUM('customer', 'payment_company', 'on_the_way_back') NOT NULL,
  amount_paise BIGINT NOT NULL,
  PRIMARY KEY (movement_id, account),
  CONSTRAINT entries_movement FOREIGN KEY (movement_id) REFERENCES movements (id) ON DELETE CASCADE,
  CONSTRAINT entries_amount CHECK (amount_paise <> 0)
)
