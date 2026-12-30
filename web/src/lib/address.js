// Turns the page's address into what to show, and back. The filter names are the ones the API uses.
const FILTER_NAMES = ['status', 'problem', 'q'];

export function readAddress(pathname, search = '') {
  let parts;
  try {
    parts = pathname.replace(/\/$/, '').split('/').slice(1).map(decodeURIComponent);
  } catch {
    return { page: 'unknown' }; // a broken %-code
  }
  const [first, runId, view, paymentId] = parts;
  if (parts.length === 0) return { page: 'home' };
  if (first === 'demo' && runId && parts.length === 2) return { page: 'demo', runId };
  if (first !== 'runs' || !runId) return { page: 'unknown' };
  if (parts.length === 2) return { page: 'summary', runId };
  if (parts.length === 3 && view === 'payments') {
    return { page: 'payments', runId, filters: readFilters(search) };
  }
  if (parts.length === 3 && view === 'unmatched') return { page: 'unmatched', runId };
  if (parts.length === 4 && view === 'payments') return { page: 'payment', runId, paymentId };
  return { page: 'unknown' };
}

// A value we don't know is kept: the API then says what's wrong with the link, instead of us quietly showing
// every payment to someone who asked for some of them.
export function readFilters(search) {
  const query = new URLSearchParams(search);
  return Object.fromEntries(FILTER_NAMES.map((name) => [name, (query.get(name) ?? '').trim()]));
}

export function writeQuery(values) {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) if (value) query.set(name, value);
  const text = query.toString();
  return text && `?${text}`;
}

export function demoAddress(runId) {
  return `/demo/${encodeURIComponent(runId)}`;
}

export function summaryAddress(runId) {
  return `/runs/${encodeURIComponent(runId)}`;
}

export function paymentsAddress(runId, { status, problem, q } = {}) {
  return `${summaryAddress(runId)}/payments${writeQuery({ status, problem, q })}`;
}

export function paymentAddress(runId, paymentId) {
  return `${paymentsAddress(runId)}/${encodeURIComponent(paymentId)}`;
}

export function unmatchedAddress(runId) {
  return `${summaryAddress(runId)}/unmatched`;
}
