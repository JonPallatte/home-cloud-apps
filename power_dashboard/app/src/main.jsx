import React from 'react';
import ReactDOM from 'react-dom/client';
import PowerDashboard from './App.jsx';

// Without this, any render error crashes to a fully blank page with zero information -
// exactly the symptom that's hard to debug from either end. This catches it, shows the
// actual error on screen instead of blank, and reports it to the add-on's own log (the
// one place that's already easy to check) since a browser-side crash otherwise never
// reaches the server log at all.
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    fetch('api/client-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: error.message, stack: (error.stack || '') + '\n' + (info.componentStack || '') }),
    }).catch(() => {});
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 24, fontFamily: 'monospace', color: '#fff', background: '#1a1a1a', minHeight: '100vh' }}>
          <h2 style={{ color: '#e05d5d' }}>Something crashed</h2>
          <p>This has been logged to the add-on's own log (Info tab -&gt; Log) - look for "FRONTEND ERROR".</p>
          <pre style={{ whiteSpace: 'pre-wrap', background: '#000', padding: 12, borderRadius: 8, fontSize: 12 }}>
            {this.state.error.message}
            {'\n\n'}
            {this.state.error.stack}
          </pre>
          <button onClick={() => window.location.reload()} style={{ marginTop: 12, padding: '8px 16px' }}>Reload</button>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <PowerDashboard />
    </ErrorBoundary>
  </React.StrictMode>
);
