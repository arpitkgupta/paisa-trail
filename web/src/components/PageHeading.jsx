// tabIndex lets the app move focus here when the page changes, so a screen reader reads the new page's name.
export function PageHeading({ className, children }) {
  return (
    <h1 id="page-heading" className={className} tabIndex={-1}>
      {children}
    </h1>
  );
}
