import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'خطای غیرمنتظره‌ای رخ داد.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Application ErrorBoundary caught:', error);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#120E0C] p-6 text-center text-[#F5EDE3]">
          <div className="w-full max-w-md rounded-2xl border border-[#D98A36]/25 bg-[#1B1410] p-8">
            <h1 className="font-display text-3xl text-[#F0A94F]">مشکلی پیش آمد</h1>
            <p className="mt-3 text-sm leading-relaxed text-[#D6C7B5]">
              هنگام اجرای برنامه خطایی رخ داد. می‌توانید صفحه را مجدداً بارگذاری کنید.
            </p>
            <p className="mt-3 break-words rounded-lg bg-[#120E0C] p-3 text-xs text-[#A3917E]" dir="ltr">
              {this.state.message.slice(0, 220)}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="rounded-xl border border-[#D98A36]/35 bg-[#261C16] px-5 py-2.5 text-sm font-bold text-[#F5EDE3] transition-colors hover:border-[#D98A36]"
              >
                تلاش مجدد بدون ری‌لود
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-xl bg-[#D98A36] px-6 py-2.5 text-sm font-bold text-[#120E0C] transition-colors hover:bg-[#F0A94F]"
              >
                بارگذاری مجدد
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
