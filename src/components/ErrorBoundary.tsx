import React, { ErrorInfo } from 'react';
import { errorLogService } from '../services/errorLogService';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { isChunkLoadError, triggerChunkReloadOnce } from '../lib/lazyWithRetry';

interface Props {
  children: React.ReactNode;
  resetKey?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
  isReloadingForUpdate: boolean;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null, isReloadingForUpdate: false };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      error,
      isReloadingForUpdate: isChunkLoadError(error),
    };
  }

  componentDidUpdate(prevProps: Props) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null, isReloadingForUpdate: false });
    }
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    if (isChunkLoadError(error)) {
      if (triggerChunkReloadOnce()) {
        this.setState({ isReloadingForUpdate: true });
        return;
      }
      this.setState({ isReloadingForUpdate: false });
    }

    console.error('ErrorBoundary caught an error:', error, errorInfo);

    errorLogService.logError(
      error.message || 'React rendering crash',
      error.stack || errorInfo.componentStack || '',
      undefined,
      undefined,
      { componentStack: errorInfo.componentStack }
    );
  }

  handleSoftRetry = () => {
    this.setState({ hasError: false, error: null, isReloadingForUpdate: false });
  };

  render() {
    if (this.state.hasError) {
      if (this.state.isReloadingForUpdate) {
        return (
          <div className="min-h-[320px] w-full flex items-center justify-center p-6">
            <div className="flex flex-col items-center gap-3 text-center">
              <Loader2 size={24} className="animate-spin text-[#7C6AF2]" />
              <p className="text-[13px] font-medium text-[#666D7C] dark:text-slate-400">
                Updating to the latest version...
              </p>
            </div>
          </div>
        );
      }

      return (
        <div className="min-h-[360px] w-full flex items-center justify-center p-6 bg-[#FAFAFB] dark:bg-slate-900 rounded-2xl border border-[#EAECEF] dark:border-slate-800">
          <div className="max-w-md text-center space-y-4">
            <div className="w-14 h-14 bg-rose-100 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400 rounded-full flex items-center justify-center mx-auto">
              <AlertCircle size={28} />
            </div>
            <h2 className="text-[18px] font-bold text-[#14151A] dark:text-white">Something went wrong</h2>
            <p className="text-[#666D7C] dark:text-slate-400 text-[13px]">
              A temporary rendering issue occurred in this section. You can retry immediately or refresh the page.
            </p>
            {this.state.error?.message && (
              <p className="text-[11px] font-mono text-[#949BA8] bg-white dark:bg-slate-950 border border-[#EAECEF] dark:border-slate-800 rounded-lg px-3 py-1.5 truncate">
                {this.state.error.message}
              </p>
            )}
            <div className="flex items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={this.handleSoftRetry}
                className="px-4 py-2 bg-white dark:bg-slate-800 hover:bg-[#F4F5F7] dark:hover:bg-slate-700 text-[#14151A] dark:text-white border border-[#EAECEF] dark:border-slate-700 rounded-xl text-[13px] font-medium transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw size={14} /> Try Again
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-5 py-2 bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] text-white rounded-xl text-[13px] font-medium transition-colors cursor-pointer"
              >
                Refresh Page
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
