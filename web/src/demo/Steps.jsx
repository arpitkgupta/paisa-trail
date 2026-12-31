const STATES = { done: 'Done', now: 'Now', later: 'Not yet', stopped: 'Stopped here', never: 'Not reached' };

// isOld: the page has stopped looking, so "now" would be untrue.
export function Steps({ steps, isOld }) {
  return (
    <ol className="steps">
      {steps.map(({ name, doing, detail, state }) => (
        <li key={doing} className={`step step-${state}`} aria-current={state === 'now' ? 'step' : undefined}>
          <p className="step-name">
            {name}
            <span className="hidden">. {state === 'now' && isOld ? 'Last seen here' : STATES[state]}.</span>
          </p>
          <p>{state === 'stopped' ? 'Stopped here.' : detail}</p>
        </li>
      ))}
    </ol>
  );
}
