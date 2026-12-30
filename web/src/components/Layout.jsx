import { Link } from './Link.jsx';

export function Layout({ children }) {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to the content
      </a>
      <p className="simulated-strip">
        <strong>Simulated data.</strong> No real shop, bank, customer or money.
      </p>
      <header className="site-header">
        <Link className="wordmark" href="/">
          Paisa Trail
        </Link>
      </header>
      <main id="main" tabIndex={-1}>
        {children}
      </main>
    </>
  );
}
