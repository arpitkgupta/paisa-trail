import { paymentAddress, paymentsAddress, unmatchedAddress } from './address.js';
import { PROBLEMS } from './words.js';

export const KINDS = Object.keys(PROBLEMS);

// The case that stands for its kind. For the first kind it's one like the ₹499 on the start page, where the shop's
// order failed. Only the server's sentence says so here; without a match any case will do.
export function pickCase(problems, code) {
  const ofKind = problems?.filter((problem) => problem.code === code) ?? [];
  return ofKind.find(({ reason }) => reason.includes('order says the payment failed')) ?? ofKind[0] ?? null;
}

// Before the problems are here, or if they don't load, the way leads to the list of that kind.
export function caseAddress(runId, code, problems) {
  if (code === 'UNMATCHED') return unmatchedAddress(runId);
  const paymentId = pickCase(problems, code)?.paymentIds[0];
  return paymentId ? paymentAddress(runId, paymentId) : paymentsAddress(runId, { problem: code });
}

// The next kind that has a case, or null after the last one.
export function nextKind(code, problems) {
  const later = KINDS.slice(KINDS.indexOf(code) + 1);
  return later.find((kind) => !problems || pickCase(problems, kind)) ?? null;
}
