import { useState } from 'react';
import { Link } from '../components/Link.jsx';
import { paymentsAddress } from '../lib/address.js';
import { goTo } from '../lib/navigation.js';
import { PAYMENT_STATUSES, PROBLEMS } from '../lib/words.js';

const problemNames = Object.fromEntries(Object.entries(PROBLEMS).map(([code, { name }]) => [code, name]));

// The address holds the filters. Only the id being typed lives here, until it's searched for.
export function Filters({ runId, filters }) {
  const [typedId, setTypedId] = useState(filters.q);
  const [shownId, setShownId] = useState(filters.q);
  if (shownId !== filters.q) {
    // The address changed, by back or forward for example: show its id.
    setShownId(filters.q);
    setTypedId(filters.q);
  }

  const apply = (changes) => goTo(paymentsAddress(runId, { ...filters, q: typedId.trim(), ...changes }));

  return (
    <form
      className="filters"
      role="search"
      aria-label="Filter payments"
      onSubmit={(event) => {
        event.preventDefault();
        apply({});
      }}
    >
      <Choice
        label="Status"
        value={filters.status}
        any="Any status"
        names={PAYMENT_STATUSES}
        onChange={(status) => apply({ status })}
      />
      <Choice
        label="Problem"
        value={filters.problem}
        any="Any problem"
        names={problemNames}
        onChange={(problem) => apply({ problem })}
      />
      <label className="field field-id">
        Payment or order id
        <span className="id-search">
          <input
            type="text"
            value={typedId}
            placeholder="pay_ or ord_, the whole id"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            onChange={(event) => setTypedId(event.target.value)}
          />
          <button type="submit">Search</button>
        </span>
      </label>
      {(filters.status || filters.problem || filters.q) && (
        <Link className="clear-filters" href={paymentsAddress(runId)}>
          Clear filters
        </Link>
      )}
    </form>
  );
}

function Choice({ label, value, any, names, onChange }) {
  return (
    <label className="field">
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{any}</option>
        {Object.entries(names).map(([code, name]) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
        {/* A mistyped link: show what it asked for, instead of pretending it asked for everything. */}
        {value && !Object.hasOwn(names, value) && <option value={value}>Unknown: {value}</option>}
      </select>
    </label>
  );
}
