import { useEffect, useRef } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary.jsx';
import { Layout } from './components/Layout.jsx';
import { DemoPage } from './demo/DemoPage.jsx';
import { readAddress } from './lib/address.js';
import { useAddress } from './lib/navigation.js';
import { HomePage } from './pages/HomePage.jsx';
import { UnknownPage } from './pages/UnknownPage.jsx';
import { StoryPage } from './payment/StoryPage.jsx';
import { PaymentsPage } from './payments/PaymentsPage.jsx';
import { SummaryPage } from './summary/SummaryPage.jsx';
import { UnmatchedPage } from './unmatched/UnmatchedPage.jsx';

const PAGES = {
  home: { title: 'Where did the money go? - Paisa Trail', isDark: true, show: () => <HomePage /> },
  demo: {
    title: 'Breaking 1,000 payments - Paisa Trail',
    isDark: true,
    show: ({ runId }) => <DemoPage runId={runId} />,
  },
  summary: { title: 'Money at risk - Paisa Trail', show: ({ runId }) => <SummaryPage runId={runId} /> },
  payments: {
    title: 'Payments - Paisa Trail',
    show: ({ runId, filters }) => <PaymentsPage runId={runId} filters={filters} />,
  },
  payment: {
    title: 'One payment - Paisa Trail',
    show: ({ runId, paymentId }) => <StoryPage runId={runId} paymentId={paymentId} />,
  },
  unmatched: {
    title: 'Bank lines with no payment - Paisa Trail',
    show: ({ runId }) => <UnmatchedPage runId={runId} />,
  },
  unknown: { title: 'Page not found - Paisa Trail', show: () => <UnknownPage /> },
};

export function App() {
  const { pathname, search } = new URL(window.location.origin + useAddress());
  const address = readAddress(pathname, search);
  const page = PAGES[address.page] ?? PAGES.unknown;
  useNewPageFocus(pathname);

  useEffect(() => {
    document.title = page.title;
  }, [page]);

  return (
    <Layout isDark={page.isDark}>
      <ErrorBoundary key={pathname}>{page.show(address)}</ErrorBoundary>
    </Layout>
  );
}

// The browser does this when it loads a page. We change pages without loading one, so we do it ourselves.
function useNewPageFocus(pathname) {
  const shownPath = useRef(pathname);
  useEffect(() => {
    if (shownPath.current === pathname) return;
    shownPath.current = pathname;
    document.getElementById('page-heading')?.focus({ preventScroll: true });
  }, [pathname]);
}
