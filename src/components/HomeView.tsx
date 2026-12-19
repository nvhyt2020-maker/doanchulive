import { useState } from 'react';
import { ArrowRight, Lock, Play, Upload, Maximize2, Volume2 } from 'lucide-react';
import { DEFAULT_BACKGROUNDS } from '../config/defaults';
import type { AppView, SyncStatus, Topic } from '../types/game';

interface HomeViewProps {
  topics: Topic[];
  questionCount: number;
  syncStatus: SyncStatus;
  onNavigate: (view: AppView) => void;
}

export function HomeView({
  topics,
  questionCount,
  syncStatus,
  onNavigate,
}: HomeViewProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const heroBg = DEFAULT_BACKGROUNDS[0];

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      {/* Firebase notice only shown when Firestore actually denies permission */}
      {syncStatus.mode === 'local-fallback' && syncStatus.code === 'permission-denied' && (
        <div className="mb-8 flex flex-col gap-3 rounded-xl border border-[#E2D4B7] bg-[#FBF8F1] px-5 py-4 text-sm text-[#5C4415] sm:flex-row sm:items-center sm:justify-between">
          <p className="leading-relaxed">
            Chưa đồng bộ được Firebase Firestore do Rules đang khóa quyền đọc/ghi. Bạn vẫn có thể dùng thử ngay; vào mục Quản trị để lấy mẫu Rules cập nhật lên Firebase Console.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="cursor-pointer self-start text-sm font-semibold text-[#8A6114] underline underline-offset-4 hover:text-[#5C4415] whitespace-nowrap shrink-0 sm:self-center"
          >
            Xem hướng dẫn
          </button>
        </div>
      )}

      {/* Hero Split */}
      <section className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12 lg:gap-10">
        <div className="flex flex-col justify-center lg:col-span-6">
          <p className="text-sm font-medium text-[#0F5C47]">
            Sân chơi chữ tiếng Việt · Không cần đăng nhập
          </p>
          <h1
            className="mt-3 font-display text-4xl font-bold leading-[1.12] tracking-tight text-[#16211E] sm:text-5xl"
            style={{ textWrap: 'balance' }}
          >
            Tạo và trình chiếu game đoán chữ trong vài phút
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-[#55635F]">
            Chọn chủ đề, số câu hỏi, tùy chỉnh hình nền và âm thanh riêng để mở màn hình Live Game toàn màn hình trên máy chiếu, máy tính hoặc điện thoại.
          </p>

          {/* 2 Primary Entry Buttons (2 nút / lô) */}
          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => onNavigate('setup')}
              className="group flex min-h-[108px] cursor-pointer flex-col justify-between rounded-xl bg-[#0F5C47] p-5 text-left text-white transition-all duration-150 hover:bg-[#0A4636] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5C47]"
            >
              <div className="flex items-center justify-between">
                <Play className="h-5 w-5 text-[#E0A93E]" />
                <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-1" />
              </div>
              <div className="mt-4">
                <span className="block font-display text-lg font-bold whitespace-nowrap">
                  Vào tạo game
                </span>
                <span className="mt-1 block text-xs text-white/80">
                  Mở cài đặt & phát Live Game ngay
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="group flex min-h-[108px] cursor-pointer flex-col justify-between rounded-xl border border-[#D4DAD6] bg-white p-5 text-left text-[#16211E] transition-all duration-150 hover:border-[#0F5C47] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5C47]"
            >
              <div className="flex items-center justify-between">
                <Lock className="h-5 w-5 text-[#0F5C47]" />
                <ArrowRight className="h-4 w-4 text-[#55635F] transition-transform duration-150 group-hover:translate-x-1 group-hover:text-[#0F5C47]" />
              </div>
              <div className="mt-4">
                <span className="block font-display text-lg font-bold whitespace-nowrap">
                  Vai trò Admin
                </span>
                <span className="mt-1 block text-xs text-[#55635F]">
                  Quản lý chủ đề & import file Word
                </span>
              </div>
            </button>
          </div>

          <div className="mt-7 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#55635F] tabular-nums">
            <span>{topics.length} chủ đề sẵn có</span>
            <span aria-hidden="true">·</span>
            <span>{questionCount} câu hỏi trong ngân hàng</span>
            <span aria-hidden="true">·</span>
            <span>{DEFAULT_BACKGROUNDS.length} hình nền mặc định</span>
          </div>
        </div>

        {/* Hero Visual Preview of Live Game Stage */}
        <div className="lg:col-span-6">
          <div className="relative h-full min-h-[300px] overflow-hidden rounded-2xl bg-[#0D1F1A]">
            {!heroImgFailed ? (
              <img
                src={heroBg.url}
                alt="Minh họa sân khấu Live Game đoán chữ"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="h-full w-full bg-gradient-to-br from-[#0D2B22] via-[#133A2E] to-[#0A1915]" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/30" />

            <div className="absolute inset-0 flex flex-col justify-between p-6 text-white sm:p-8">
              <div className="flex items-center justify-between text-xs text-white/80 tabular-nums">
                <span>Ghép chữ · Câu 1/10</span>
                <span>00:25</span>
              </div>

              <div className="my-auto py-6 text-center">
                <p className="font-display text-2xl font-bold leading-snug text-white sm:text-3xl">
                  Ghép từ từ các chữ gợi ý sau
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {['M', 'A', 'I', 'M', 'A', 'I'].map((char, idx) => (
                    <span
                      key={idx}
                      className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#E0A93E]/60 bg-[#0D1F1A]/85 font-display text-xl font-bold text-[#F5D07E]"
                    >
                      {char}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-white/15 pt-4 text-xs text-white/75">
                <span>Giao diện Live Game toàn màn hình</span>
                <span>Tự động chuyển câu</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet 3-column capability overview */}
      <section className="mt-16 border-t border-[#E2E6E3] pt-10">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
          <div>
            <Upload className="h-5 w-5 text-[#0F5C47]" />
            <h2 className="mt-3 font-display text-lg font-bold text-[#16211E]">
              Import Word ghi tiếp
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#55635F]">
              Hỗ trợ file .docx và .txt theo mẫu Câu / Chủ đề / Đáp án phân tách bằng dấu |. Tự động giữ lại toàn bộ câu hỏi cũ khi thêm mới.
            </p>
          </div>
          <div>
            <Volume2 className="h-5 w-5 text-[#0F5C47]" />
            <h2 className="mt-3 font-display text-lg font-bold text-[#16211E]">
              Hình nền & âm thanh riêng
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#55635F]">
              Đặt tối đa 5 link ảnh nền để bốc ngẫu nhiên theo từng câu, cùng link MP3 cho nhạc nền, trả lời đúng và sai hoặc dùng sẵn âm thanh mặc định.
            </p>
          </div>
          <div>
            <Maximize2 className="h-5 w-5 text-[#0F5C47]" />
            <h2 className="mt-3 font-display text-lg font-bold text-[#16211E]">
              Chơi mượt trên mọi màn hình
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#55635F]">
              Bật chế độ Full màn hình một chạm, chữ lớn rõ nét khi chiếu hội trường và tối ưu thao tác chạm trên điện thoại.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
