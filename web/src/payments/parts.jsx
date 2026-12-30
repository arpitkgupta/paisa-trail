import { problemName } from '../lib/words.js';

// isChecked is null while we don't know, for example when the summary didn't load.
const NO_PROBLEMS = { true: 'None found', false: 'Not checked yet', null: 'Not known' };

// The colour only repeats what the word already says.
const TONES = { paid: 'good', processed: 'good', failed: 'bad' };

export function Status({ code, names, none }) {
  if (code === null) return <span className="muted">{none}</span>;
  return <span className={`status status-${TONES[code] ?? 'open'}`}>{names[code] ?? code}</span>;
}

export function ProblemNames({ codes, isChecked }) {
  if (codes.length === 0) return <span className="muted">{NO_PROBLEMS[isChecked]}</span>;
  return (
    <ul className="problem-names">
      {codes.map((code) => (
        <li key={code}>{problemName(code)}</li>
      ))}
    </ul>
  );
}
