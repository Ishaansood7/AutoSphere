import { Component } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || 'An unexpected interface error occurred.',
    };
  }

  handleRetry = () => {
    this.setState({ hasError: false, message: '' });
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <main className="min-h-screen bg-[#f4f5f7] text-[#111315] flex items-center justify-center px-4">
          <div className="max-w-md w-full bg-white rounded-3xl border border-[#e5e7eb] p-8 text-center space-y-4 shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-extrabold text-[#111315]">Something went wrong</h1>
            <p className="text-sm text-[#4b5563]">
              We hit an unexpected rendering error. Your account data and bookings remain safe on the server.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={this.handleRetry}
                className="inline-flex items-center gap-2 bg-[#111315] hover:bg-[#b58918] text-white text-xs font-bold px-5 py-2.5 rounded-xl transition cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Reload Page</span>
              </button>
              <a
                href="/"
                className="inline-flex items-center justify-center bg-gray-100 hover:bg-gray-200 text-[#111315] text-xs font-bold px-5 py-2.5 rounded-xl transition"
              >
                Go Home
              </a>
            </div>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
