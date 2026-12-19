import type { AppView } from '../types/game';

interface HeaderProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
}

export function Header({ currentView, onNavigate }: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#E2E6E3] bg-[#FFFFFF]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="font-display text-lg font-bold tracking-tight text-[#16211E] transition-colors hover:text-[#0F5C47] whitespace-nowrap shrink-0 cursor-pointer"
        >
          Đoán Chữ Studio
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#55635F]">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className={`cursor-pointer whitespace-nowrap shrink-0 transition-colors hover:text-[#16211E] ${
              currentView === 'home'
                ? 'text-[#0F5C47] underline decoration-2 underline-offset-8'
                : ''
            }`}
          >
            Trang chủ
          </button>
          <button
            type="button"
            onClick={() => onNavigate('setup')}
            className={`cursor-pointer whitespace-nowrap shrink-0 transition-colors hover:text-[#16211E] ${
              currentView === 'setup'
                ? 'text-[#0F5C47] underline decoration-2 underline-offset-8'
                : ''
            }`}
          >
            Tạo game
          </button>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className={`cursor-pointer whitespace-nowrap shrink-0 transition-colors hover:text-[#16211E] ${
              currentView === 'admin'
                ? 'text-[#0F5C47] underline decoration-2 underline-offset-8'
                : ''
            }`}
          >
            Quản trị
          </button>
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('setup')}
            className="cursor-pointer rounded-lg bg-[#0F5C47] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0A4636] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5C47] whitespace-nowrap shrink-0"
          >
            Vào tạo game
          </button>
        </div>
      </div>
    </header>
  );
}
