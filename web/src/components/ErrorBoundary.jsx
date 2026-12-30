import { Component } from 'react';
import { Failed } from './States.jsx';

const ERROR = { message: 'Something on this page broke. Reloading it may help.' };

// Without this, one unreadable value would leave a blank page.
export class ErrorBoundary extends Component {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  render() {
    if (!this.state.broken) return this.props.children;
    return <Failed error={ERROR} onRetry={() => window.location.reload()} />;
  }
}
