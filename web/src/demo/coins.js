// The 1,000 payments as coins. Which coin is which payment means nothing until the check is done.
export const COLUMNS = 40;
export const ROWS = 25;
export const COINS = COLUMNS * ROWS;

// Where every red mark belongs: one place in its pile for each problem.
// - payments: the coins that move to a pile. Two payments charged for one order share a place, so they end as one mark.
//   A payment with two problems can only go to one pile.
// - extras: marks no coin moves to. A bank entry isn't a payment, and neither is a payment's second problem.
export function sortIntoPiles(problems) {
  const heights = {};
  const payments = new Map();
  const extras = [];
  for (const { code, paymentIds } of problems) {
    const place = heights[code] ?? 0;
    heights[code] = place + 1;
    const free = code === 'UNMATCHED' ? [] : paymentIds.filter((paymentId) => !payments.has(paymentId));
    for (const paymentId of free) payments.set(paymentId, { code, place });
    if (free.length === 0) extras.push({ code, place });
  }
  return { payments: [...payments.values()], extras };
}

// Spreads `count` places over the first `among` coins, always the same ones. Steps of 0.618 of the whole never bunch up.
export function spread(count, among) {
  const free = Array.from({ length: Math.min(among, COINS) }, (_, index) => index);
  const places = [];
  for (let turn = 1; turn <= count && free.length > 0; turn += 1) {
    const [place] = free.splice(Math.floor(((turn * 0.618034) % 1) * free.length), 1);
    places.push(place);
  }
  return places;
}
