/**
 * PulseYT Music — Safe React ErrorBoundary
 * Authored by Roshan Panday
 * Copyright (c) 2026 Roshan Panday (MIT License)
 */

import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
  name?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error(`[ErrorBoundary:${this.props.name ?? 'UI'}]`, error, info);
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback !== undefined) {
        return this.props.fallback;
      }
      return (
        <div className="error-boundary-fallback">
          <p>Something went wrong in {this.props.name ?? 'this panel'}.</p>
          <button
            type="button"
            className="secondary-btn"
            onClick={() => this.setState({ hasError: false })}
          >
            Reload Panel
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
