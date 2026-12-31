import { Link } from './Link.jsx';

export function Layout({ children }) {
  return (
    <div className="site">
      <a className="skip-link" href="#main">
        Skip to the content
      </a>
      <header className="site-header">
        <Link className="wordmark" href="/">
          Paisa Trail
        </Link>
        <p className="simulated">
          <strong>Simulated data.</strong> No real shop, bank, customer or money.
        </p>
      </header>
      <main id="main" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
