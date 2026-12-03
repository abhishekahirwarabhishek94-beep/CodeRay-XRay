import React from 'react';
import { OctagonAlert, RotateCcw } from 'lucide-react';

export interface ErrorBoundaryProps {
  name?: string;
  compact?: boolean;
  resetLabel?: string;
  onReset?: () => void;
  resetKeys?: unknown[];
  children: React.ReactNode;
}

export interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  componentStack: string | null;
}

function keysChanged(prev: unknown[] = [], next: unknown[] = []): boolean {
  if (prev.length !== next.length) return true;
  for (let i = 0; i < prev.length; i++) {
    if (!Object.is(prev[i], next[i])) return true;
  }
  return false;
}

const IS_DEV = Boolean(
  (import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV
);

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      componentStack: null,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      error,
      componentStack: null,
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    this.setState({ componentStack: info.componentStack ?? null });
    if (IS_DEV) {
      console.error(
        `[ErrorBoundary:${this.props.name ?? 'Application'}] Uncaught render error:`,
        error,
        info.componentStack
      );
    }
  }

  override componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && keysChanged(prevProps.resetKeys, this.props.resetKeys)) {
      this.setState({ hasError: false, error: null, componentStack: null });
    }
  }

  handleReset = (): void => {
    this.setState({ hasError: false, error: null, componentStack: null });
    this.props.onReset?.();
  };

  override render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { name = 'Panel', compact = false, resetLabel = 'Reset & Recover' } = this.props;
    const message = this.state.error?.message || 'An unexpected rendering error occurred.';
    const devDetails =
      IS_DEV && (this.state.error?.stack || this.state.componentStack)
        ? [this.state.error?.stack, this.state.componentStack].filter(Boolean).join('\n')
        : null;

    return (
      <div
        role="alert"
        className={`h-full w-full flex flex-col items-center justify-center bg-[#0B0F19] text-slate-100 ${
          compact ? 'p-4' : 'min-h-[260px] p-6'
        }`}
      >
        <div
          className={`w-full ${
            compact ? 'max-w-md p-4' : 'max-w-lg p-5'
          } rounded-xl border border-red-500/45 bg-[#0F1624] shadow-xl space-y-3`}
        >
          <div className="flex items-start gap-3">
            <OctagonAlert className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1 space-y-1">
              <h2 className="font-mono text-sm font-bold text-red-300">
                {name} encountered an error
              </h2>
              <p className="text-xs text-slate-300 break-words">{message}</p>
            </div>
          </div>

          {devDetails && (
            <details className="rounded-lg border border-[#1E293B] bg-[#0B0F19] p-2 text-[11px]">
              <summary className="cursor-pointer font-mono text-amber-300 select-none">
                Developer Stack Trace (DEV mode)
              </summary>
              <pre className="mt-2 max-h-36 overflow-auto font-mono text-[10px] text-slate-400 whitespace-pre-wrap">
                {devDetails}
              </pre>
            </details>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-400/45 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{resetLabel}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
