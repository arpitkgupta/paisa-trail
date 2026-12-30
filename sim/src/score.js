// Compares what the server found with the answers. Nothing here is used by the server.
import { CODES } from './options.js';

// Two problems are the same one when they have the same code and are about the same thing.
function subjectOf({ code, orderIds, refundIds, lineIds }) {
  const about = { UNMATCHED: lineIds, REFUND_LATE: refundIds }[code] ?? orderIds;
  return `${code} ${[...about].sort().join(' ')}`;
}

const IDS = ['orderIds', 'paymentIds', 'refundIds', 'lineIds'];
const sameDetails = (one, other) =>
  one.amountPaise === other.amountPaise
  && IDS.every((name) => [...one[name]].sort().join() === [...other[name]].sort().join());

// `planted` is the list in answers.json, `reported` the server's list. For each code: how many were found, how many were
// missed, how many alarms were false, and how many were found with another amount or other ids than the answer has.
export function score(planted, reported) {
  const bySubject = new Map(planted.map((problem) => [subjectOf(problem), problem]));
  const result = Object.fromEntries(CODES.map((code) => [code, { found: 0, missed: 0, falseAlarms: 0, wrongDetails: 0 }]));
  const seen = new Set();
  const mistakes = [];

  for (const problem of reported) {
    const subject = subjectOf(problem);
    const answer = bySubject.get(subject);
    const counts = result[problem.code];
    if (!answer || seen.has(subject)) {
      counts.falseAlarms += 1;
      mistakes.push(`false alarm: ${subject}`);
      continue;
    }
    seen.add(subject);
    counts.found += 1;
    if (!sameDetails(answer, problem)) {
      counts.wrongDetails += 1;
      mistakes.push(`wrong details: ${subject}`);
    }
  }
  for (const [subject, { code }] of bySubject) {
    if (seen.has(subject)) continue;
    result[code].missed += 1;
    mistakes.push(`missed: ${subject}`);
  }
  return { result, mistakes };
}
