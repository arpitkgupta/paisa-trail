// Order amounts, in whole paise.

const COMMON_PRICES_PAISE = [
  9900, 14900, 19900, 24900, 29900, 39900, 49900, 59900, 79900, 99900, 129900, 149900, 199900, 249900, 499900,
];

export function createAmounts(random) {
  const used = new Set();
  const keptForOne = new Set();

  function unusualAmount() {
    if (random.chance(0.7)) return random.whole(50, 5000) * 100; // ₹50 to ₹5,000, whole rupees
    return random.whole(5000, 2_500_000); // ₹50 to ₹25,000, with paise
  }

  // Many orders share an amount, as in a real shop.
  function ordinary() {
    let amount;
    do {
      amount = random.chance(0.5) ? random.pick(COMMON_PRICES_PAISE) : unusualAmount();
    } while (keptForOne.has(amount));
    used.add(amount);
    return amount;
  }

  // An amount no other order in this run has. Where a payment has no bank reference, the amount and the time are all
  // that ties it to its bank line, so a second order with the same amount would make our own answer wrong.
  function onlyOnce() {
    let amount;
    do {
      amount = unusualAmount();
    } while (used.has(amount));
    used.add(amount);
    keptForOne.add(amount);
    return amount;
  }

  return { ordinary, onlyOnce };
}
