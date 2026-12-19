import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  CheckCircle2,
  Clock,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AnswerOutcome,
  AnswerRecord,
  GameSettings,
  LiveQuestion,
} from '../types/game';
import { gameAudio } from '../utils/audio';
import { isAnswerCorrect, splitQuestionHintTiles } from '../utils/normalize';

type LivePhase = 'PLAYING' | 'PAUSED' | 'FEEDBACK' | 'SUMMARY';

interface LiveGameViewProps {
  questions: LiveQuestion[];
  settings: GameSettings;
  onReplay: () => void;
  onExit: () => void;
}

export function LiveGameView({
  questions,
  settings,
  onReplay,
  onExit,
}: LiveGameViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const advanceTimerRef = useRef<number | null>(null);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [phase, setPhase] = useState<LivePhase>('PLAYING');
  const [timeLeft, setTimeLeft] = useState(settings.secondsPerQuestion);
  const [userInput, setUserInput] = useState('');
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [lastOutcome, setLastOutcome] = useState<AnswerOutcome | null>(null);
  const [lastSubmitted, setLastSubmitted] = useState('');
  const [records, setRecords] = useState<AnswerRecord[]>([]);

  const currentQuestion = questions[currentIndex];
  const { stem, tiles } = useMemo(
    () =>
      currentQuestion
        ? splitQuestionHintTiles(currentQuestion.text)
        : { stem: '', tiles: [] },
    [currentQuestion]
  );

  // Start background music on mount and stop on unmount
  useEffect(() => {
    gameAudio.setMuted(false);
    gameAudio.startBackground(settings.bgMusicUrl);

    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);

    return () => {
      gameAudio.stopBackground();
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
      }
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, [settings.bgMusicUrl]);

  // Reset per-question image fallback and focus input
  useEffect(() => {
    setImgFailed(false);
    if (phase === 'PLAYING') {
      inputRef.current?.focus();
    }
  }, [currentIndex, phase]);

  const moveToNextOrFinish = useCallback(() => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    setUserInput('');
    setLastOutcome(null);
    setLastSubmitted('');
    if (currentIndex + 1 >= questions.length) {
      setPhase('SUMMARY');
    } else {
      setCurrentIndex((prev) => prev + 1);
      setTimeLeft(settings.secondsPerQuestion);
      setPhase('PLAYING');
    }
  }, [currentIndex, questions.length, settings.secondsPerQuestion]);

  const resolveQuestion = useCallback(
    (outcome: AnswerOutcome, submittedText: string) => {
      if (!currentQuestion || phase === 'FEEDBACK' || phase === 'SUMMARY') return;

      const timeUsedSec = Math.max(0, settings.secondsPerQuestion - timeLeft);
      setLastOutcome(outcome);
      setLastSubmitted(submittedText);
      setPhase('FEEDBACK');

      setRecords((prev) => [
        ...prev,
        {
          questionId: currentQuestion.id,
          questionText: currentQuestion.text,
          topicName: currentQuestion.topicName,
          userAnswer: submittedText,
          correctAnswers: currentQuestion.answers,
          outcome,
          timeUsedSec,
        },
      ]);

      if (outcome === 'correct') {
        gameAudio.playCorrect(settings.correctSoundUrl);
      } else {
        gameAudio.playWrong(settings.wrongSoundUrl);
      }

      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
      }
      advanceTimerRef.current = window.setTimeout(() => {
        moveToNextOrFinish();
      }, Math.max(1200, settings.autoAdvanceDelaySec * 1000));
    },
    [
      currentQuestion,
      phase,
      timeLeft,
      settings.secondsPerQuestion,
      settings.correctSoundUrl,
      settings.wrongSoundUrl,
      settings.autoAdvanceDelaySec,
      moveToNextOrFinish,
    ]
  );

  // Countdown timer loop
  useEffect(() => {
    if (phase !== 'PLAYING') return;

    if (timeLeft <= 0) {
      resolveQuestion('timeout', '');
      return;
    }

    const timerId = window.setTimeout(() => {
      const nextVal = timeLeft - 1;
      if (nextVal > 0 && nextVal <= 5) {
        gameAudio.playTick();
      }
      setTimeLeft(nextVal);
    }, 1000);

    return () => window.clearTimeout(timerId);
  }, [phase, timeLeft, resolveQuestion]);

  const handleAnswerSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (phase !== 'PLAYING' || !currentQuestion) return;
    const trimmed = userInput.trim();
    if (!trimmed) return;

    const correct = isAnswerCorrect(
      trimmed,
      currentQuestion.answers,
      settings.ignoreDiacritics
    );
    resolveQuestion(correct ? 'correct' : 'wrong', trimmed);
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    gameAudio.setMuted(next);
  };

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await (containerRef.current || document.documentElement).requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be restricted inside some embedded preview iframes
    }
  };

  const handleExit = async () => {
    gameAudio.stopBackground();
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignore
      }
    }
    onExit();
  };

  const scoreCount = useMemo(
    () => records.filter((r) => r.outcome === 'correct').length,
    [records]
  );

  const progressPct = Math.max(
    0,
    Math.min(100, (timeLeft / Math.max(1, settings.secondsPerQuestion)) * 100)
  );

  // Summary Screen
  if (phase === 'SUMMARY' || !currentQuestion) {
    const accuracy =
      questions.length > 0
        ? Math.round((scoreCount / questions.length) * 100)
        : 0;

    return (
      <div
        ref={containerRef}
        className="min-h-screen bg-[#0D1F1A] px-4 py-10 text-white sm:px-6 lg:px-8"
      >
        <div className="mx-auto max-w-4xl">
          <div className="flex flex-col items-start justify-between gap-4 border-b border-white/15 pb-6 sm:flex-row sm:items-end">
            <div>
              <p className="text-sm text-[#E0A93E]">Tổng kết lượt chơi</p>
              <h1 className="mt-1 font-display text-4xl font-bold sm:text-5xl tabular-nums">
                {scoreCount} / {questions.length} câu đúng
              </h1>
              <p className="mt-2 text-base text-white/75 tabular-nums">
                Độ chính xác: {accuracy}%
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={onReplay}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#E0A93E] px-5 py-3 text-sm font-bold text-[#14201C] transition-colors hover:bg-[#ECC05E] whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Chơi lại</span>
              </button>
              <button
                type="button"
                onClick={handleExit}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/25 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/10 whitespace-nowrap"
              >
                <span>Về cài đặt</span>
              </button>
            </div>
          </div>

          <div className="mt-8 overflow-x-auto rounded-2xl border border-white/15 bg-black/25">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead>
                <tr className="border-b border-white/15 text-xs text-white/70">
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">Câu hỏi</th>
                  <th className="px-4 py-3">Bạn trả lời</th>
                  <th className="px-4 py-3">Đáp án đúng</th>
                  <th className="px-4 py-3 text-right">Kết quả</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {records.map((r, idx) => (
                  <tr key={`${r.questionId}-${idx}`}>
                    <td className="px-4 py-3 tabular-nums text-white/65">
                      {idx + 1}
                    </td>
                    <td className="px-4 py-3 text-white">{r.questionText}</td>
                    <td className="px-4 py-3 text-white/80">
                      {r.userAnswer || '—'}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#F5D07E]">
                      {r.correctAnswers.join(' | ')}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {r.outcome === 'correct' && (
                        <span className="font-semibold text-[#5EE3AE]">Đúng</span>
                      )}
                      {r.outcome === 'wrong' && (
                        <span className="font-semibold text-[#FCA5A5]">Sai</span>
                      )}
                      {r.outcome === 'timeout' && (
                        <span className="font-semibold text-[#FCD34D]">Hết giờ</span>
                      )}
                      {r.outcome === 'skipped' && (
                        <span className="font-medium text-white/65">Bỏ qua</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="relative flex min-h-screen w-full flex-col overflow-hidden bg-[#0D1F1A] text-white"
    >
      {/* Dynamic Random Background Image */}
      {!imgFailed ? (
        <img
          src={currentQuestion.backgroundImage}
          alt="Hình nền câu hỏi Live Game"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-[#0F2F25] via-[#0D1F1A] to-[#081310]" />
      )}

      {/* Measured contrast scrim for guaranteed WCAG legibility */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/55 to-black/80" />

      {/* Top Countdown Progress Line */}
      <div className="relative z-10 h-1.5 w-full bg-white/15">
        <div
          className={`h-full transition-transform duration-1000 linear origin-left ${
            timeLeft <= 5 ? 'bg-[#EF4444]' : 'bg-[#E0A93E]'
          }`}
          style={{ transform: `scaleX(${progressPct / 100})` }}
        />
      </div>

      {/* Unobtrusive Top HUD */}
      <header className="relative z-10 flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-8">
        <div className="flex items-center gap-3 text-sm font-medium text-white/90 sm:text-base tabular-nums">
          <span>
            Câu {currentIndex + 1}/{questions.length}
          </span>
          <span aria-hidden="true" className="text-white/40">
            ·
          </span>
          <span className="truncate max-w-[180px] sm:max-w-none">
            {currentQuestion.topicName}
          </span>
          <span aria-hidden="true" className="text-white/40">
            ·
          </span>
          <span>Điểm: {scoreCount}</span>
        </div>

        <div className="flex items-center gap-2">
          <div
            className={`mr-1 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-lg font-bold tabular-nums sm:text-xl ${
              timeLeft <= 5
                ? 'bg-[#B42318]/85 text-white'
                : 'bg-black/45 text-[#F5D07E]'
            }`}
          >
            <Clock className="h-4 w-4 sm:h-5 sm:w-5" />
            <span>{String(timeLeft).padStart(2, '0')}s</span>
          </div>

          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg bg-black/40 text-white transition-colors hover:bg-black/65"
          >
            {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={() =>
              setPhase((cur) => (cur === 'PLAYING' ? 'PAUSED' : cur === 'PAUSED' ? 'PLAYING' : cur))
            }
            disabled={phase === 'FEEDBACK'}
            aria-label={phase === 'PAUSED' ? 'Tiếp tục' : 'Tạm dừng'}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg bg-black/40 text-white transition-colors hover:bg-black/65 disabled:opacity-40"
          >
            {phase === 'PAUSED' ? (
              <Play className="h-5 w-5" />
            ) : (
              <Pause className="h-5 w-5" />
            )}
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            aria-label={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg bg-black/40 text-white transition-colors hover:bg-black/65"
          >
            {isFullscreen ? (
              <Minimize2 className="h-5 w-5" />
            ) : (
              <Maximize2 className="h-5 w-5" />
            )}
          </button>

          <button
            type="button"
            onClick={handleExit}
            aria-label="Thoát Live Game"
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg bg-black/40 text-white transition-colors hover:bg-[#B42318]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Main Question Stage */}
      <main className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center px-4 py-6 text-center sm:px-8">
        <div key={currentQuestion.id} className="w-full animate-stage-in">
          <h1
            className="mx-auto max-w-4xl font-display font-bold leading-[1.22] tracking-tight text-white drop-shadow-sm"
            style={{
              fontSize: 'clamp(1.75rem, 4.4vw, 3.6rem)',
              textWrap: 'balance',
            }}
          >
            {stem}
          </h1>

          {/* Tactile Letter / Word Tiles if question contains slash-separated clues */}
          {tiles.length > 0 && (
            <div className="mt-8 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3.5">
              {tiles.map((tile, idx) => (
                <span
                  key={`${tile}-${idx}`}
                  className="inline-flex min-h-[52px] min-w-[52px] items-center justify-center rounded-xl border border-[#E0A93E]/70 bg-[#0D1F1A]/85 px-4 py-2 font-display text-2xl font-bold text-[#F5D07E] shadow-md sm:min-h-[68px] sm:min-w-[68px] sm:px-5 sm:text-4xl"
                >
                  {tile}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Answer Input Area */}
        <form
          onSubmit={handleAnswerSubmit}
          className="mt-10 flex w-full max-w-2xl flex-col gap-3 sm:flex-row"
        >
          <input
            ref={inputRef}
            type="text"
            value={userInput}
            disabled={phase !== 'PLAYING'}
            onChange={(e) => setUserInput(e.target.value)}
            placeholder="Nhập câu trả lời của bạn..."
            autoComplete="off"
            className="min-h-[56px] flex-1 rounded-xl border border-white/25 bg-black/50 px-5 py-3 text-lg font-medium text-white placeholder:text-white/55 backdrop-blur-sm focus:border-[#E0A93E] focus:outline-none focus:ring-2 focus:ring-[#E0A93E]/40 sm:text-xl"
          />
          <button
            type="submit"
            disabled={phase !== 'PLAYING' || !userInput.trim()}
            className="min-h-[56px] cursor-pointer rounded-xl bg-[#E0A93E] px-7 py-3 text-base font-bold text-[#14201C] transition-colors hover:bg-[#ECC05E] disabled:cursor-not-allowed disabled:opacity-50 sm:text-lg whitespace-nowrap"
          >
            Trả lời
          </button>
        </form>

        {/* Host Action Bar */}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-4 text-sm text-white/80">
          <button
            type="button"
            disabled={phase !== 'PLAYING'}
            onClick={() => resolveQuestion('skipped', '')}
            className="inline-flex cursor-pointer items-center gap-1.5 underline underline-offset-4 transition-colors hover:text-white disabled:opacity-40"
          >
            <SkipForward className="h-4 w-4" />
            <span>Hiện đáp án & chuyển câu</span>
          </button>
        </div>

        {/* Feedback Overlay on Answer / Timeout */}
        {phase === 'FEEDBACK' && lastOutcome && (
          <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]">
            <div className="w-full max-w-lg animate-feedback-pop rounded-2xl border border-white/20 bg-[#10241E]/95 p-7 text-center shadow-2xl">
              {lastOutcome === 'correct' ? (
                <CheckCircle2 className="mx-auto h-14 w-14 text-[#4ADE80]" />
              ) : lastOutcome === 'timeout' ? (
                <Clock className="mx-auto h-14 w-14 text-[#FCD34D]" />
              ) : (
                <XCircle className="mx-auto h-14 w-14 text-[#F87171]" />
              )}

              <h2 className="mt-4 font-display text-3xl font-bold text-white">
                {lastOutcome === 'correct'
                  ? 'Chính xác!'
                  : lastOutcome === 'timeout'
                  ? 'Hết thời gian!'
                  : lastOutcome === 'skipped'
                  ? 'Đáp án đúng'
                  : 'Chưa chính xác!'}
              </h2>

              {lastSubmitted && lastOutcome === 'wrong' && (
                <p className="mt-2 text-sm text-white/70">
                  Bạn trả lời: <span className="text-white">{lastSubmitted}</span>
                </p>
              )}

              <div className="mt-5 rounded-xl bg-black/35 px-4 py-4">
                <p className="text-xs text-white/65">Đáp án chấp nhận</p>
                <p className="mt-1 font-display text-2xl font-bold text-[#F5D07E] sm:text-3xl">
                  {currentQuestion.answers.join(' | ')}
                </p>
              </div>

              <button
                type="button"
                onClick={moveToNextOrFinish}
                className="mt-6 cursor-pointer rounded-lg bg-white/15 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/25"
              >
                {currentIndex + 1 >= questions.length
                  ? 'Xem tổng kết ngay'
                  : 'Sang câu tiếp theo ngay'}
              </button>
            </div>
          </div>
        )}

        {/* Pause Overlay */}
        {phase === 'PAUSED' && (
          <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
            <div className="w-full max-w-sm rounded-2xl border border-white/20 bg-[#10241E] p-7 text-center">
              <h2 className="font-display text-2xl font-bold text-white">
                Đang tạm dừng
              </h2>
              <div className="mt-6 flex justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setPhase('PLAYING')}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#E0A93E] px-5 py-2.5 text-sm font-bold text-[#14201C] hover:bg-[#ECC05E]"
                >
                  <Play className="h-4 w-4" />
                  <span>Tiếp tục</span>
                </button>
                <button
                  type="button"
                  onClick={handleExit}
                  className="cursor-pointer rounded-lg border border-white/25 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/10"
                >
                  Thoát
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
