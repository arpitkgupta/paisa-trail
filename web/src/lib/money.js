const grouped = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

// 18725000 paise -> "₹1,87,250.00". Only whole numbers are ever divided, so nothing is rounded.
export function formatRupees(amountPaise) {
  if (!Number.isSafeInteger(amountPaise)) {
    throw new TypeError(`Money must be a whole number of paise, got ${amountPaise}`);
  }
  const size = Math.abs(amountPaise);
  const paise = size % 100;
  const rupees = (size - paise) / 100;
  const sign = amountPaise < 0 ? '-' : '';
  return `${sign}₹${grouped.format(rupees)}.${String(paise).padStart(2, '0')}`;
}

export function formatCount(count) {
  return grouped.format(count);
}
