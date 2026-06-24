import React, { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export default class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
    this.setState({
      error,
      errorInfo
    });
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#2D213F] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl p-8 overflow-hidden flex flex-col max-h-[90vh]">
            <h2 className="text-3xl font-bold text-gray-900 mb-4 border-b pb-2">
              Application Error
            </h2>
            <div className="mb-6 text-rose-600 bg-rose-50 p-4 rounded-lg font-mono text-sm overflow-x-auto whitespace-pre-wrap break-all">
              <strong>{this.state.error && this.state.error.toString()}</strong>
            </div>
            <div className="flex-1 overflow-auto bg-gray-50 rounded-lg border p-4 text-xs font-mono text-gray-700 whitespace-pre">
              {this.state.errorInfo?.componentStack}
            </div>
            <div className="mt-6 flex justify-end">
                <button
                    onClick={() => {
                        localStorage.removeItem('elora_auth_bypass');
                        window.location.href = '/login';
                    }}
                    className="px-6 py-3 bg-[#2D213F] hover:bg-[#3d2d55] text-white font-semibold rounded-lg transition-colors"
                >
                    Clear Session & Return to Login
                </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
