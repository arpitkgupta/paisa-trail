import { problemName } from '../lib/words.js';

const NO_PROBLEMS = { done: 'None found', waiting: 'Checking now', not_run: 'Not checked yet' };

// The colour only repeats what the word already says.
const TONES = { paid: 'good', processed: 'good', failed: 'bad' };

export function Status({ code, names, none }) {
  if (code === null) return <span className="muted">{none}</span>;
  return <span className={`status status-${TONES[code] ?? 'open'}`}>{names[code] ?? code}</span>;
}

export function ProblemNames({ codes, matchingState }) {
  // The state is null when the summary didn't load.
  if (codes.length === 0) return <span className="muted">{NO_PROBLEMS[matchingState] ?? 'Not known'}</span>;
  return (
    <ul className="problem-names">
      {codes.map((code) => (
        <li key={code}>{problemName(code)}</li>
      ))}
    </ul>
  );
}
