import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  onExit: () => void;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Prevents any unexpected runtime error inside Live Game from turning into a blank/black screen.
 */
export class LiveErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || 'Đã xảy ra lỗi không mong muốn.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('LiveGameView runtime error:', error, info);
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[100dvh] w-full flex-col items-center justify-center bg-[#0F2A22] px-6 py-12 text-center text-white">
          <h1 className="font-display text-3xl font-bold text-[#FFE082]">
            Không hiển thị được màn hình Live
          </h1>
          <p className="mt-3 max-w-lg text-sm leading-relaxed text-[#C8E0D7]">
            {this.state.errorMessage}
          </p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, errorMessage: '' });
              this.props.onExit();
            }}
            className="mt-6 cursor-pointer rounded-lg bg-[#E0A93E] px-6 py-3 text-sm font-bold text-[#14201C] transition-colors hover:bg-[#ECC05E]"
          >
            Quay lại cài đặt
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
