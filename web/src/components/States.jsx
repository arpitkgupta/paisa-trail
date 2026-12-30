// What a part of the page shows when it has no data to show yet, or none at all.

export function Loading({ children = 'Loading…' }) {
  return (
    <p className="state muted" role="status">
      {children}
    </p>
  );
}

export function Empty({ title, children }) {
  return (
    <div className="state" role="status">
      <p className="state-title">{title}</p>
      {children}
    </div>
  );
}

// children: another way out, for when trying again can't help.
export function Failed({ error, onRetry, children }) {
  return (
    <div className="state" role="alert">
      <p className="state-title missing">This didn&apos;t load</p>
      <p>{error.message}</p>
      {error.mayPass !== false && onRetry && (
        <button type="button" onClick={onRetry}>
          Try again
        </button>
      )}
      {children}
    </div>
  );
}
