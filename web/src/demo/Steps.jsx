const STATES = { done: 'Done', now: 'Now', later: 'Not yet', stopped: 'Stopped', never: 'Not reached' };

// isOld: the page has stopped looking, so a turning mark would be untrue.
export function Steps({ steps, isOld }) {
  return (
    <section className="panel" aria-labelledby="steps-heading">
      <h2 id="steps-heading">Step by step</h2>
      <ol className="rows">
        {steps.map(({ name, detail, state }, index) => (
          <li key={name} className={`row step step-${state}`} aria-current={state === 'now' ? 'step' : undefined}>
            <span className="step-number" aria-hidden="true">
              {index + 1}
            </span>
            <strong className="step-name">{name}</strong>
            <span className="step-state">
              {state === 'now' && !isOld && <span className="loading-mark" aria-hidden="true" />}
              {state === 'now' && isOld ? 'Last seen here' : STATES[state]}
            </span>
            <p className="step-detail small">{detail}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
