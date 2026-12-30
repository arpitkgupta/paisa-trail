// While records arrive, something can move between pages and come back a second time. It keeps its place in the list
// and takes the newer details, so nobody sees one payment twice.
export function addPage(items, nextPage, idOf) {
  const newer = new Map(nextPage.map((item) => [idOf(item), item]));
  const known = new Set(items.map(idOf));
  return [...items.map((item) => newer.get(idOf(item)) ?? item), ...nextPage.filter((item) => !known.has(idOf(item)))];
}
