import { Link } from '../components/Link.jsx';
import { summaryAddress } from '../lib/address.js';

const RUNS = {
  run_example: 'checked, with problems',
  run_notchecked: 'not checked yet',
  run_receiving: 'messages still arriving',
  run_checking: 'being checked, done after a few looks',
  run_nothing: 'nothing in it yet',
  run_clean1: 'checked, no problems',
  run_huge01: 'very large numbers',
  run_loading: 'never answers',
  run_broken: 'the database is down',
  run_offline: 'no network',
  run_missing: "doesn't exist",
};

export default function ExampleRuns() {
  return (
    <section className="panel">
      <h2>Example runs</h2>
      <p className="muted">Only shown while developing, with VITE_EXAMPLE_DATA=yes.</p>
      <ul>
        {Object.entries(RUNS).map(([runId, what]) => (
          <li key={runId}>
            <Link href={summaryAddress(runId)}>{runId}</Link>: {what}
          </li>
        ))}
      </ul>
    </section>
  );
}
