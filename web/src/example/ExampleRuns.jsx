import { Link } from '../components/Link.jsx';
import { demoAddress, summaryAddress } from '../lib/address.js';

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

const DEMO_RUNS = {
  run_demoplanting: 'live view, stays at the first step',
  run_demoreceiving: 'live view, stays at the second',
  run_demochecking: 'live view, stays at the third',
  run_demoscoring: 'live view, stays at the fourth',
  run_demodone: 'live view, everything found',
  run_demomissed: 'live view, some missed',
  run_demofailed: 'live view, stopped halfway',
  run_demolost: 'live view, the server goes away after a few looks',
  run_demogone: 'live view, removed',
};

const STARTS = {
  sleepy: 'the site is asleep and fails twice',
  running: 'a run is already going',
  limit: 'too many runs',
  lost: 'no answer when the run is asked for',
  down: 'the database is down',
};

export default function ExampleRuns() {
  return (
    <section className="section">
      <h2>Example runs</h2>
      <p className="muted">Only shown while developing, with VITE_EXAMPLE_DATA=yes.</p>
      <ul>
        {Object.entries(RUNS).map(([runId, what]) => (
          <li key={runId}>
            <Link href={summaryAddress(runId)}>{runId}</Link>: {what}
          </li>
        ))}
        {Object.entries(DEMO_RUNS).map(([runId, what]) => (
          <li key={runId}>
            <Link href={demoAddress(runId)}>{runId}</Link>: {what}
          </li>
        ))}
        {Object.entries(STARTS).map(([start, what]) => (
          <li key={start}>
            <Link href={`/?start=${start}`}>The button, {start}</Link>: {what}
          </li>
        ))}
      </ul>
    </section>
  );
}
