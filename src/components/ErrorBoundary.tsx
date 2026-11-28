import { Component, type ErrorInfo, type ReactNode } from 'react';
import { UI_BUTTON_PRIMARY } from '../styles/tokens';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('trulense UI error boundary caught an error:', error, info.componentStack);
  }

  private handleReset = (): void => {
    this.setState({ hasError: false });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="mx-auto my-16 max-w-lg rounded-md border border-[#FECACA] bg-white p-8 text-center">
          <h2 className="font-editorial text-xl font-semibold text-[#0F172A]">
            Something went wrong
          </h2>
          <p className="mt-2 text-sm text-[#475569]">
            An unexpected display error occurred. Your demo session can be safely reset below.
          </p>
          <button
            type="button"
            onClick={this.handleReset}
            className={`${UI_BUTTON_PRIMARY} mt-6`}
          >
            Reload view
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
