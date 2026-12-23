import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('FoodLoop UI boundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8F7F4] text-[#141715] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-black/10 p-8 text-center">
            <h1 className="text-2xl font-bold tracking-tight mb-2">Something went wrong</h1>
            <p className="text-sm text-[#575C58] mb-6 leading-relaxed">
              We ran into a temporary issue displaying this view. Please reload to continue rescuing meals.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-[#12372A] text-white text-sm font-medium hover:bg-[#1E523F] transition-colors cursor-pointer"
            >
              Reload FoodLoop
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
