const STATES = { done: 'Done', now: 'Now', later: 'Not yet', stopped: 'Stopped', never: 'Not reached' };

// isOld: the page has stopped looking, so "now" would be untrue.
export function Steps({ steps, isOld }) {
  return (
    <section className="section" aria-labelledby="steps-heading">
      <h2 id="steps-heading">Step by step</h2>
      <ol className="steps">
        {steps.map(({ name, detail, state }) => (
          <li key={name} className={`step step-${state}`} aria-current={state === 'now' ? 'step' : undefined}>
            <strong className="step-name">{name}</strong>
            <span className="step-state small">{state === 'now' && isOld ? 'Last seen here' : STATES[state]}</span>
            <p className="step-detail small">{detail}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
