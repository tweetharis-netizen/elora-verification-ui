import React, { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class SandboxErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false
  };

  public static getDerivedStateFromError(_: Error): State {
    return { hasError: true };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('SimulationSandbox caught an error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="border border-slate-800 rounded-lg p-4 bg-slate-900/50 text-slate-400 text-sm">
          Simulation failed to render. The generated code contained a critical error.
        </div>
      );
    }

    return this.props.children;
  }
}
