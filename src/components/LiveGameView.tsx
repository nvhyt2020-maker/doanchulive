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
  Monitor,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Smartphone,
  Trophy,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AnswerOutcome,
  AnswerRecord,
  GameSettings,
  LeaderboardEntry,
  LiveQuestion,
  StageLayoutMode,
  TikTokComment,
  TikTokConnectionState,
} from '../types/game';
import { gameAudio } from '../utils/audio';
import { isAnswerCorrect, splitQuestionHintTiles } from '../utils/normalize';
import { TikTokBridgeClient } from '../utils/tiktokClient';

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
  const tiktokClientRef = useRef<TikTokBridgeClient | null>(null);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [phase, setPhase] = useState<LivePhase>('PLAYING');
  const [timeLeft, setTimeLeft] = useState(settings.secondsPerQuestion);
  const [userInput, setUserInput] = useState('');
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [layoutMode, setLayoutMode] = useState<StageLayoutMode>(
    settings.layoutMode || 'landscape'
  );
  const [lastOutcome, setLastOutcome] = useState<AnswerOutcome | null>(null);
  const [lastSubmitted, setLastSubmitted] = useState('');
  const [lastWinner, setLastWinner] = useState<{
    nickname: string;
    uniqueId: string;
  } | null>(null);
  const [records, setRecords] = useState<AnswerRecord[]>([]);

  // TikTok LIVE state
  const [tiktokState, setTiktokState] =
    useState<TikTokConnectionState>('disconnected');
  const [tiktokMsg, setTiktokMsg] = useState('');
  const [recentComments, setRecentComments] = useState<TikTokComment[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);

  const currentQuestion = questions[currentIndex];
  const isVertical = layoutMode === 'vertical';
  const canRevealAnswers = settings.revealAnswers !== false;

  const safeAnswers = useMemo(() => {
    if (!currentQuestion) return [];
    if (Array.isArray(currentQuestion.answers)) {
      return currentQuestion.answers.map((a) => String(a ?? '').trim()).filter(Boolean);
    }
    const raw = String(currentQuestion.answers ?? '').trim();
    return raw ? raw.split('|').map((a) => a.trim()).filter(Boolean) : [];
  }, [currentQuestion]);

  const safeQuestionText = String(currentQuestion?.text ?? '');

  const { leadIn, clueText, tiles } = useMemo(
    () =>
      currentQuestion
        ? splitQuestionHintTiles(safeQuestionText)
        : { leadIn: '', clueText: '', tiles: [] },
    [currentQuestion, safeQuestionText]
  );

  // Refs to avoid stale closures inside WebSocket message callback
  const phaseRef = useRef(phase);
  const currentQuestionRef = useRef(currentQuestion);
  const resolveRef = useRef<
    (
      outcome: AnswerOutcome,
      submittedText: string,
      winner?: { nickname: string; uniqueId: string; avatar?: string }
    ) => void
  >(() => {});

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    currentQuestionRef.current = currentQuestion;
  }, [currentQuestion]);

  // Start background music & listen for fullscreen changes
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

  // Connect to TikTok LIVE bridge when enabled
  useEffect(() => {
    if (!settings.tiktokEnabled || !settings.tiktokUsername || !settings.tiktokBridgeUrl) {
      return;
    }

    const client = new TikTokBridgeClient({
      onStatus: (state, message) => {
        setTiktokState(state);
        setTiktokMsg(message || '');
      },
      onComment: (incoming) => {
        setRecentComments((prev) => [incoming, ...prev].slice(0, 3));

        if (phaseRef.current !== 'PLAYING') return;
        const activeQ = currentQuestionRef.current;
        if (!activeQ) return;
        const activeAnswers = Array.isArray(activeQ.answers)
          ? activeQ.answers
          : [String(activeQ.answers ?? '')];

        if (
          isAnswerCorrect(
            incoming.comment,
            activeAnswers,
            settings.ignoreDiacritics
          )
        ) {
          resolveRef.current('correct', incoming.comment, {
            nickname: incoming.nickname,
            uniqueId: incoming.uniqueId,
            avatar: incoming.avatar,
          });
        }
      },
    });

    tiktokClientRef.current = client;
    client.connect(settings.tiktokBridgeUrl, settings.tiktokUsername);

    return () => {
      client.disconnect();
      tiktokClientRef.current = null;
    };
  }, [
    settings.tiktokEnabled,
    settings.tiktokBridgeUrl,
    settings.tiktokUsername,
    settings.ignoreDiacritics,
  ]);

  // Reset per-question image fallback and focus manual input in landscape mode
  useEffect(() => {
    setImgFailed(false);
    if (phase === 'PLAYING' && !settings.tiktokEnabled) {
      inputRef.current?.focus();
    }
  }, [currentIndex, phase, settings.tiktokEnabled]);

  const moveToNextOrFinish = useCallback(() => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    setUserInput('');
    setLastOutcome(null);
    setLastSubmitted('');
    setLastWinner(null);
    if (currentIndex + 1 >= questions.length) {
      setPhase('SUMMARY');
    } else {
      setCurrentIndex((prev) => prev + 1);
      setTimeLeft(settings.secondsPerQuestion);
      setPhase('PLAYING');
    }
  }, [currentIndex, questions.length, settings.secondsPerQuestion]);

  const resolveQuestion = useCallback(
    (
      outcome: AnswerOutcome,
      submittedText: string,
      winner?: { nickname: string; uniqueId: string; avatar?: string }
    ) => {
      if (!currentQuestion || phase === 'FEEDBACK' || phase === 'SUMMARY') return;

      const timeUsedSec = Math.max(0, settings.secondsPerQuestion - timeLeft);
      setLastOutcome(outcome);
      setLastSubmitted(submittedText);
      setLastWinner(
        winner ? { nickname: winner.nickname, uniqueId: winner.uniqueId } : null
      );
      setPhase('FEEDBACK');

      if (outcome === 'correct' && winner) {
        setLeaderboard((prev) => {
          const existing = prev.find((p) => p.uniqueId === winner.uniqueId);
          const next = existing
            ? prev.map((p) =>
                p.uniqueId === winner.uniqueId
                  ? {
                      ...p,
                      nickname: winner.nickname,
                      score: p.score + 1,
                      lastCorrectAt: Date.now(),
                    }
                  : p
              )
            : [
                ...prev,
                {
                  uniqueId: winner.uniqueId,
                  nickname: winner.nickname,
                  avatar: winner.avatar,
                  score: 1,
                  lastCorrectAt: Date.now(),
                },
              ];
          return next.sort(
            (a, b) => b.score - a.score || a.lastCorrectAt - b.lastCorrectAt
          );
        });
      }

      setRecords((prev) => [
        ...prev,
        {
          questionId: currentQuestion.id,
          questionText: safeQuestionText,
          topicName: currentQuestion.topicName || '',
          userAnswer: submittedText,
          correctAnswers: safeAnswers,
          outcome,
          timeUsedSec,
          winnerNickname: winner?.nickname,
          winnerUniqueId: winner?.uniqueId,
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
      safeQuestionText,
      safeAnswers,
      phase,
      timeLeft,
      settings.secondsPerQuestion,
      settings.correctSoundUrl,
      settings.wrongSoundUrl,
      settings.autoAdvanceDelaySec,
      moveToNextOrFinish,
    ]
  );

  useEffect(() => {
    resolveRef.current = resolveQuestion;
  }, [resolveQuestion]);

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
      safeAnswers,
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
    tiktokClientRef.current?.disconnect();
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

  const topLeaderboard = leaderboard.slice(0, isVertical ? 3 : 5);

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

          {/* TikTok Leaderboard Summary */}
          {leaderboard.length > 0 && (
            <section className="mt-8 rounded-2xl border border-[#F5C451]/35 bg-black/30 p-6">
              <h2 className="flex items-center gap-2 font-display text-xl font-bold text-[#FFE082]">
                <Trophy className="h-5 w-5" />
                <span>Bảng xếp hạng người chơi TikTok LIVE</span>
              </h2>
              <div className="mt-4 divide-y divide-white/10">
                {leaderboard.slice(0, 10).map((entry, idx) => (
                  <div
                    key={entry.uniqueId}
                    className="flex items-center justify-between gap-4 py-3 text-sm"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-6 font-mono font-bold tabular-nums text-[#F5D07E]">
                        {idx + 1}.
                      </span>
                      <span className="truncate font-semibold text-white">
                        {entry.nickname}
                      </span>
                      <span className="truncate text-xs text-white/55">
                        @{entry.uniqueId}
                      </span>
                    </div>
                    <span className="font-mono font-bold tabular-nums text-[#5EE3AE] whitespace-nowrap">
                      {entry.score} điểm
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <div className="mt-8 overflow-x-auto rounded-2xl border border-white/15 bg-black/25">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead>
                <tr className="border-b border-white/15 text-xs text-white/70">
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">Câu hỏi</th>
                  <th className="px-4 py-3">Người thắng / Trả lời</th>
                  {canRevealAnswers && (
                    <th className="px-4 py-3">Đáp án đúng</th>
                  )}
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
                      {!canRevealAnswers && r.outcome === 'correct'
                        ? r.winnerNickname || 'Đã trả lời đúng'
                        : r.winnerNickname
                        ? `${r.winnerNickname} — "${r.userAnswer}"`
                        : r.userAnswer || '—'}
                    </td>
                    {canRevealAnswers && (
                      <td className="px-4 py-3 font-medium text-[#F5D07E]">
                        {r.correctAnswers.join(' | ')}
                      </td>
                    )}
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
      className={`relative flex min-h-[100dvh] w-full items-center justify-center bg-[#0F2A22] text-white ${
        isVertical ? 'p-0 sm:py-4' : ''
      }`}
    >
      {/* Inner Stage: Full width in landscape, crisp 9:16 frame in vertical TikTok mode */}
      <div
        className={`relative flex flex-col overflow-hidden bg-[#13352B] ${
          isVertical
            ? 'min-h-[100dvh] w-full max-w-[460px] sm:min-h-0 sm:h-[calc(100dvh-2rem)] sm:aspect-[9/16] sm:rounded-2xl sm:border sm:border-white/20 sm:shadow-2xl'
            : 'min-h-[100dvh] w-full'
        }`}
      >
        {/* Dynamic Random Background Image */}
        {!imgFailed && currentQuestion.backgroundImage ? (
          <img
            src={currentQuestion.backgroundImage}
            alt="Hình nền câu hỏi Live Game"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#174A3B] via-[#103027] to-[#0A201A]" />
        )}

        {/* Balanced contrast scrim — keeps background vivid while preserving text legibility */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/30 to-black/58" />

        {/* Top Countdown Progress Line */}
        <div className="relative z-10 h-1.5 w-full bg-white/15">
          <div
            className={`h-full origin-left transition-transform duration-1000 linear ${
              timeLeft <= 5 ? 'bg-[#EF4444]' : 'bg-[#E0A93E]'
            }`}
            style={{ transform: `scaleX(${progressPct / 100})` }}
          />
        </div>

        {/* Unobtrusive Top HUD */}
        <header
          className={`relative z-10 flex flex-wrap items-center justify-between gap-2 px-4 py-3 ${
            isVertical ? 'sm:px-4' : 'sm:px-8 sm:py-4'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-white/90 sm:text-sm tabular-nums">
            <span className="whitespace-nowrap">
              Câu {currentIndex + 1}/{questions.length}
            </span>
            <span aria-hidden="true" className="text-white/40">
              ·
            </span>
            <span className="truncate max-w-[140px] sm:max-w-[220px]">
              {currentQuestion.topicName}
            </span>
            {!isVertical && (
              <>
                <span aria-hidden="true" className="text-white/40">
                  ·
                </span>
                <span className="whitespace-nowrap">Điểm: {scoreCount}</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <div
              className={`mr-1 inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-mono text-base font-bold tabular-nums ${
                timeLeft <= 5
                  ? 'bg-[#B42318]/85 text-white'
                  : 'bg-black/45 text-[#F5D07E]'
              }`}
            >
              <Clock className="h-4 w-4" />
              <span>{String(timeLeft).padStart(2, '0')}s</span>
            </div>

            <button
              type="button"
              onClick={() =>
                setLayoutMode((cur) =>
                  cur === 'landscape' ? 'vertical' : 'landscape'
                )
              }
              aria-label={isVertical ? 'Chuyển sang màn hình ngang' : 'Chuyển sang khung dọc 9:16'}
              title={isVertical ? 'Khung ngang' : 'Khung dọc 9:16 TikTok'}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg bg-black/40 text-white transition-colors hover:bg-black/65"
            >
              {isVertical ? (
                <Monitor className="h-4 w-4" />
              ) : (
                <Smartphone className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg bg-black/40 text-white transition-colors hover:bg-black/65"
            >
              {muted ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                setPhase((cur) =>
                  cur === 'PLAYING'
                    ? 'PAUSED'
                    : cur === 'PAUSED'
                    ? 'PLAYING'
                    : cur
                )
              }
              disabled={phase === 'FEEDBACK'}
              aria-label={phase === 'PAUSED' ? 'Tiếp tục' : 'Tạm dừng'}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg bg-black/40 text-white transition-colors hover:bg-black/65 disabled:opacity-40"
            >
              {phase === 'PAUSED' ? (
                <Play className="h-4 w-4" />
              ) : (
                <Pause className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleFullscreen}
              aria-label={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg bg-black/40 text-white transition-colors hover:bg-black/65"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={handleExit}
              aria-label="Thoát Live Game"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg bg-black/40 text-white transition-colors hover:bg-[#B42318]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* TikTok Connection Strip (only shown when TikTok LIVE mode is enabled) */}
        {settings.tiktokEnabled && (
          <div className="relative z-10 flex flex-wrap items-center justify-center gap-2 px-4 text-center text-xs">
            <span
              className={`rounded-md px-2.5 py-1 font-medium ${
                tiktokState === 'connected'
                  ? 'bg-[#0F5C47]/80 text-[#D7F5E9]'
                  : tiktokState === 'error'
                  ? 'bg-[#B42318]/85 text-white'
                  : 'bg-black/45 text-[#FFE082]'
              }`}
            >
              {tiktokState === 'connected'
                ? `Đang nhận bình luận @${settings.tiktokUsername}`
                : tiktokMsg || `TikTok @${settings.tiktokUsername}`}
            </span>
            {tiktokState === 'error' && (
              <button
                type="button"
                onClick={() =>
                  tiktokClientRef.current?.connect(
                    settings.tiktokBridgeUrl,
                    settings.tiktokUsername
                  )
                }
                className="cursor-pointer rounded-md bg-white/15 px-2.5 py-1 font-semibold text-white hover:bg-white/25"
              >
                Thử nối lại
              </button>
            )}
          </div>
        )}

        {/* Main Question Stage — kept in upper safe area in 9:16 vertical mode */}
        <main
          className={`relative z-10 mx-auto flex w-full flex-1 flex-col items-center text-center ${
            isVertical
              ? 'justify-start px-5 pt-6 pb-[26%]'
              : 'max-w-5xl justify-center px-4 py-6 sm:px-8'
          }`}
        >
          {/* Compact Top Leaderboard */}
          {topLeaderboard.length > 0 && (
            <div
              className={`mb-5 w-full rounded-xl border border-white/15 bg-black/40 px-4 py-2.5 text-left backdrop-blur-xs ${
                isVertical ? 'max-w-full' : 'max-w-xl'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-[#F5D07E]">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Trophy className="h-3.5 w-3.5" />
                  Bảng xếp hạng
                </span>
                <span className="text-white/60 tabular-nums">
                  {leaderboard.length} người ghi điểm
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/90 tabular-nums">
                {topLeaderboard.map((entry, idx) => (
                  <span key={entry.uniqueId} className="truncate max-w-[180px]">
                    <strong className="text-[#F5D07E]">{idx + 1}.</strong>{' '}
                    {entry.nickname} ({entry.score})
                  </span>
                ))}
              </div>
            </div>
          )}

          <div key={currentQuestion.id} className="w-full animate-stage-in">
            {/* Lead-in prompt: calm cool mint-silver so eyes snap straight to the clue */}
            {leadIn && (
              <p
                className="mx-auto max-w-4xl font-sans font-medium leading-snug tracking-normal text-[#C8E0D7] drop-shadow-sm"
                style={{
                  fontSize: isVertical
                    ? 'clamp(1rem, 2.1vh, 1.25rem)'
                    : 'clamp(1.15rem, 2.3vw, 1.85rem)',
                  textWrap: 'balance',
                }}
              >
                {leadIn}
              </p>
            )}

            {/* Main text clue: bold warm gold when paired with lead-in */}
            {clueText && (
              <h1
                className={`mx-auto max-w-4xl font-display font-bold leading-[1.22] tracking-tight drop-shadow-sm ${
                  leadIn ? 'mt-3 text-[#FFE082]' : 'text-white'
                }`}
                style={{
                  fontSize: isVertical
                    ? 'clamp(1.5rem, 3.3vh, 2.15rem)'
                    : 'clamp(1.85rem, 4.4vw, 3.6rem)',
                  textWrap: 'balance',
                }}
              >
                {clueText.split(/(\.{2,}|_{2,})/g).map((part, idx) =>
                  /^(\.{2,}|_{2,})$/.test(part) ? (
                    <span
                      key={idx}
                      className="mx-1.5 inline-block min-w-[3.2ch] border-b-[4px] border-white/85 align-baseline text-transparent select-none"
                    >
                      ____
                    </span>
                  ) : (
                    <span key={idx}>{part}</span>
                  )
                )}
              </h1>
            )}

            {/* Tactile Letter / Word Tiles */}
            {tiles.length > 0 && (
              <div
                className={`mt-6 flex flex-wrap items-center justify-center ${
                  isVertical ? 'gap-2' : 'gap-2.5 sm:gap-3.5'
                }`}
              >
                {tiles.map((tile, idx) => (
                  <span
                    key={`${tile}-${idx}`}
                    className={`inline-flex items-center justify-center rounded-xl border border-[#F5C451]/80 bg-[#0D1F1A]/88 font-display font-bold text-[#FFE082] shadow-lg ${
                      isVertical
                        ? 'min-h-[44px] min-w-[44px] px-3 py-1.5 text-xl'
                        : 'min-h-[54px] min-w-[54px] px-4 py-2 text-2xl sm:min-h-[70px] sm:min-w-[70px] sm:px-5 sm:text-4xl'
                    }`}
                  >
                    {tile}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Manual Answer Input (always usable for host or solo play) */}
          <form
            onSubmit={handleAnswerSubmit}
            className={`mt-7 flex w-full gap-2.5 ${
              isVertical ? 'flex-col' : 'max-w-2xl flex-col sm:flex-row'
            }`}
          >
            <input
              ref={inputRef}
              type="text"
              value={userInput}
              disabled={phase !== 'PLAYING'}
              onChange={(e) => setUserInput(e.target.value)}
              placeholder={
                settings.tiktokEnabled
                  ? 'Bình luận trên TikTok hoặc nhập tại đây...'
                  : 'Nhập câu trả lời của bạn...'
              }
              autoComplete="off"
              className={`min-h-[50px] flex-1 rounded-xl border border-white/25 bg-black/50 px-4 py-2.5 font-medium text-white placeholder:text-white/55 backdrop-blur-sm focus:border-[#E0A93E] focus:outline-none focus:ring-2 focus:ring-[#E0A93E]/40 ${
                isVertical ? 'text-base' : 'text-lg sm:min-h-[56px] sm:text-xl'
              }`}
            />
            <button
              type="submit"
              disabled={phase !== 'PLAYING' || !userInput.trim()}
              className={`min-h-[50px] cursor-pointer rounded-xl bg-[#E0A93E] px-6 py-2.5 font-bold text-[#14201C] transition-colors hover:bg-[#ECC05E] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap ${
                isVertical ? 'text-sm' : 'text-base sm:min-h-[56px] sm:text-lg'
              }`}
            >
              Trả lời
            </button>
          </form>

          {/* Latest incoming TikTok comments preview */}
          {settings.tiktokEnabled && recentComments.length > 0 && (
            <div className="mt-4 w-full max-w-md space-y-1 text-left text-xs text-white/75">
              {recentComments.map((c) => (
                <p key={c.id} className="truncate rounded-md bg-black/35 px-3 py-1">
                  <strong className="text-[#FFE082]">{c.nickname}:</strong>{' '}
                  {c.comment}
                </p>
              ))}
            </div>
          )}

          {/* Host Action Bar */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-4 text-xs text-white/80 sm:text-sm">
            <button
              type="button"
              disabled={phase !== 'PLAYING'}
              onClick={() => resolveQuestion('skipped', '')}
              className="inline-flex cursor-pointer items-center gap-1.5 underline underline-offset-4 transition-colors hover:text-white disabled:opacity-40"
            >
              <SkipForward className="h-4 w-4" />
              <span>
                {canRevealAnswers
                  ? 'Hiện đáp án & chuyển câu'
                  : 'Bỏ qua & chuyển câu'}
              </span>
            </button>
          </div>
        </main>

        {/* Feedback Overlay on Answer / Timeout */}
        {phase === 'FEEDBACK' && lastOutcome && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]">
            <div className="w-full max-w-md animate-feedback-pop rounded-2xl border border-white/20 bg-[#10241E]/95 p-6 text-center shadow-2xl">
              {lastOutcome === 'correct' ? (
                <CheckCircle2 className="mx-auto h-12 w-12 text-[#4ADE80]" />
              ) : lastOutcome === 'timeout' ? (
                <Clock className="mx-auto h-12 w-12 text-[#FCD34D]" />
              ) : (
                <XCircle className="mx-auto h-12 w-12 text-[#F87171]" />
              )}

              <h2 className="mt-3 font-display text-2xl font-bold text-white sm:text-3xl">
                {lastOutcome === 'correct'
                  ? lastWinner
                    ? `${lastWinner.nickname} trả lời đúng!`
                    : 'Chính xác!'
                  : lastOutcome === 'timeout'
                  ? 'Hết thời gian!'
                  : lastOutcome === 'skipped'
                  ? canRevealAnswers
                    ? 'Đáp án đúng'
                    : 'Đã bỏ qua câu hỏi'
                  : 'Chưa chính xác!'}
              </h2>

              {lastWinner && lastOutcome === 'correct' && (
                <p className="mt-1 text-xs text-[#C8E0D7]">
                  @{lastWinner.uniqueId} · +1 điểm
                </p>
              )}

              {lastSubmitted && lastOutcome === 'wrong' && (
                <p className="mt-2 text-sm text-white/70">
                  Bạn trả lời: <span className="text-white">{lastSubmitted}</span>
                </p>
              )}

              {canRevealAnswers ? (
                <div className="mt-4 rounded-xl bg-black/35 px-4 py-3.5">
                  <p className="text-xs text-white/65">Đáp án chấp nhận</p>
                  <p className="mt-1 font-display text-2xl font-bold text-[#FFE082]">
                    {safeAnswers.join(' | ')}
                  </p>
                </div>
              ) : (
                <p className="mt-4 text-sm text-[#C8E0D7]">
                  Đáp án được ẩn theo cài đặt lượt chơi.
                </p>
              )}

              <button
                type="button"
                onClick={moveToNextOrFinish}
                className="mt-5 cursor-pointer rounded-lg bg-white/15 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-white/25"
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
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
            <div className="w-full max-w-xs rounded-2xl border border-white/20 bg-[#10241E] p-6 text-center">
              <h2 className="font-display text-2xl font-bold text-white">
                Đang tạm dừng
              </h2>
              <div className="mt-5 flex justify-center gap-3">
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
      </div>
    </div>
  );
}
