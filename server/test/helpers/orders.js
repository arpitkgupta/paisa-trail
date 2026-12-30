// Every order a list can be in: 3 items give 6 lists, 5 give 120.
export function allOrders(items) {
  if (items.length <= 1) return [items];
  return items.flatMap((item, i) => allOrders(items.toSpliced(i, 1)).map((rest) => [item, ...rest]));
}
