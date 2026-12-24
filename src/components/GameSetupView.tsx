import { useEffect, useMemo, useState } from 'react';
import { Play, Radio, Smartphone, Monitor, Square, Volume2 } from 'lucide-react';
import { DEFAULT_BACKGROUNDS } from '../config/defaults';
import {
  loadSavedGameSettings,
  persistGameSettings,
} from '../services/dataRepository';
import type {
  GameSettings,
  GameTopicSelection,
  LiveQuestion,
  Question,
  StageLayoutMode,
  Topic,
} from '../types/game';
import { gameAudio } from '../utils/audio';
import {
  isSafeMediaUrl,
  isSafeWebSocketUrl,
  shuffleArray,
} from '../utils/normalize';

interface GameSetupViewProps {
  topics: Topic[];
  questions: Question[];
  onStartLiveGame: (liveQuestions: LiveQuestion[], settings: GameSettings) => void;
}

const TIME_PRESETS = [10, 15, 20, 30, 45, 60];

function buildInitialSelections(
  topics: Topic[],
  questions: Question[],
  saved?: GameTopicSelection[]
): GameTopicSelection[] {
  const countMap = new Map<string, number>();
  for (const q of questions) {
    countMap.set(q.topicId, (countMap.get(q.topicId) || 0) + 1);
  }
  const savedMap = new Map<string, GameTopicSelection>();
  saved?.forEach((s) => savedMap.set(s.topicId, s));

  return topics.map((t) => {
    const available = countMap.get(t.id) || 0;
    const prev = savedMap.get(t.id);
    if (prev) {
      return {
        topicId: t.id,
        enabled: available > 0 && prev.enabled,
        count: Math.max(0, Math.min(available, prev.count)),
      };
    }
    return {
      topicId: t.id,
      enabled: t.defaultSelected && available > 0,
      count: Math.min(available, available >= 3 ? 2 : available),
    };
  });
}

export function GameSetupView({
  topics,
  questions,
  onStartLiveGame,
}: GameSetupViewProps) {
  const saved = useMemo(() => loadSavedGameSettings(), []);

  const [secondsPerQuestion, setSecondsPerQuestion] = useState<number>(
    saved?.secondsPerQuestion ?? 20
  );
  const [topicSelections, setTopicSelections] = useState<GameTopicSelection[]>(() =>
    buildInitialSelections(topics, questions, saved?.topicSelections)
  );
  const [backgroundUrls, setBackgroundUrls] = useState<string[]>(() => {
    const raw = saved?.backgroundUrls || [];
    return [0, 1, 2, 3, 4].map((idx) => raw[idx] || '');
  });
  const [bgMusicUrl, setBgMusicUrl] = useState<string>(saved?.bgMusicUrl || '');
  const [correctSoundUrl, setCorrectSoundUrl] = useState<string>(
    saved?.correctSoundUrl || ''
  );
  const [wrongSoundUrl, setWrongSoundUrl] = useState<string>(
    saved?.wrongSoundUrl || ''
  );
  const [ignoreDiacritics, setIgnoreDiacritics] = useState<boolean>(
    saved?.ignoreDiacritics ?? false
  );
  const [revealAnswers, setRevealAnswers] = useState<boolean>(
    saved?.revealAnswers ?? true
  );
  const [autoAdvanceDelaySec, setAutoAdvanceDelaySec] = useState<number>(
    saved?.autoAdvanceDelaySec ?? 2.5
  );
  const [layoutMode, setLayoutMode] = useState<StageLayoutMode>(
    saved?.layoutMode ?? 'landscape'
  );
  const [tiktokEnabled, setTiktokEnabled] = useState<boolean>(
    saved?.tiktokEnabled ?? false
  );
  const [tiktokBridgeUrl, setTiktokBridgeUrl] = useState<string>(
    saved?.tiktokBridgeUrl || 'ws://localhost:8080'
  );
  const [tiktokUsername, setTiktokUsername] = useState<string>(
    saved?.tiktokUsername || ''
  );
  const [previewingAudio, setPreviewingAudio] = useState<'bg' | 'correct' | 'wrong' | null>(
    null
  );
  const [errorMsg, setErrorMsg] = useState('');
  const [failedThumbIdx, setFailedThumbIdx] = useState<Record<number, boolean>>({});

  // Keep topic list synchronized if Admin added/removed topics
  useEffect(() => {
    setTopicSelections((prev) => buildInitialSelections(topics, questions, prev));
  }, [topics, questions]);

  // Clean up audio preview on unmount
  useEffect(() => {
    return () => {
      gameAudio.stopPreview();
    };
  }, []);

  const availableByTopic = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of questions) {
      map.set(q.topicId, (map.get(q.topicId) || 0) + 1);
    }
    return map;
  }, [questions]);

  const totalSelectedQuestions = useMemo(() => {
    return topicSelections.reduce((sum, sel) => {
      if (!sel.enabled) return sum;
      const avail = availableByTopic.get(sel.topicId) || 0;
      return sum + Math.min(avail, Math.max(0, sel.count));
    }, 0);
  }, [topicSelections, availableByTopic]);

  const currentSettings: GameSettings = useMemo(
    () => ({
      secondsPerQuestion: Math.max(5, Math.min(300, secondsPerQuestion || 20)),
      topicSelections,
      backgroundUrls: backgroundUrls.map((u) => u.trim()),
      bgMusicUrl: bgMusicUrl.trim(),
      correctSoundUrl: correctSoundUrl.trim(),
      wrongSoundUrl: wrongSoundUrl.trim(),
      ignoreDiacritics,
      revealAnswers,
      autoAdvanceDelaySec,
      layoutMode,
      tiktokEnabled,
      tiktokBridgeUrl: tiktokBridgeUrl.trim(),
      tiktokUsername: tiktokUsername.trim().replace(/^@+/, ''),
    }),
    [
      secondsPerQuestion,
      topicSelections,
      backgroundUrls,
      bgMusicUrl,
      correctSoundUrl,
      wrongSoundUrl,
      ignoreDiacritics,
      revealAnswers,
      autoAdvanceDelaySec,
      layoutMode,
      tiktokEnabled,
      tiktokBridgeUrl,
      tiktokUsername,
    ]
  );

  const handleToggleTopic = (topicId: string) => {
    setTopicSelections((prev) =>
      prev.map((sel) => {
        if (sel.topicId !== topicId) return sel;
        const avail = availableByTopic.get(topicId) || 0;
        const nextEnabled = !sel.enabled;
        return {
          ...sel,
          enabled: nextEnabled,
          count:
            nextEnabled && sel.count === 0 ? Math.min(avail, 1) : sel.count,
        };
      })
    );
  };

  const handleCountChange = (topicId: string, rawVal: string) => {
    const avail = availableByTopic.get(topicId) || 0;
    const parsed = parseInt(rawVal, 10);
    const count = Number.isNaN(parsed) ? 0 : Math.max(0, Math.min(avail, parsed));
    setTopicSelections((prev) =>
      prev.map((sel) =>
        sel.topicId === topicId
          ? { ...sel, count, enabled: count > 0 ? true : sel.enabled }
          : sel
      )
    );
  };

  const handleBgUrlChange = (idx: number, val: string) => {
    setBackgroundUrls((prev) => prev.map((item, i) => (i === idx ? val : item)));
    setFailedThumbIdx((prev) => ({ ...prev, [idx]: false }));
  };

  const handleToggleAudioPreview = (kind: 'bg' | 'correct' | 'wrong') => {
    if (previewingAudio === kind) {
      gameAudio.stopPreview();
      setPreviewingAudio(null);
      return;
    }
    gameAudio.stopPreview();
    if (kind === 'bg') {
      gameAudio.startBackground(bgMusicUrl);
      setPreviewingAudio('bg');
    } else if (kind === 'correct') {
      gameAudio.playCorrect(correctSoundUrl);
      setPreviewingAudio('correct');
      setTimeout(() => setPreviewingAudio((cur) => (cur === 'correct' ? null : cur)), 1400);
    } else {
      gameAudio.playWrong(wrongSoundUrl);
      setPreviewingAudio('wrong');
      setTimeout(() => setPreviewingAudio((cur) => (cur === 'wrong' ? null : cur)), 1200);
    }
  };

  const handleStartGame = () => {
    setErrorMsg('');
    gameAudio.stopPreview();

    const pool: Question[] = [];
    for (const sel of topicSelections) {
      if (!sel.enabled || sel.count <= 0) continue;
      const topicQuestions = questions.filter((q) => q.topicId === sel.topicId);
      const picked = shuffleArray(topicQuestions).slice(0, sel.count);
      pool.push(...picked);
    }

    if (pool.length === 0) {
      setErrorMsg('Hãy chọn ít nhất 1 chủ đề và số câu hỏi lớn hơn 0 để bắt đầu.');
      return;
    }

    if (tiktokEnabled) {
      if (!isSafeWebSocketUrl(tiktokBridgeUrl)) {
        setErrorMsg('Link cầu nối TikTok cần bắt đầu bằng ws:// hoặc wss://');
        return;
      }
      if (!tiktokUsername.trim().replace(/^@+/, '')) {
        setErrorMsg('Vui lòng nhập username kênh TikTok đang phát live.');
        return;
      }
    }

    // Build active background image pool (custom safe URLs if provided, else default 5)
    const customValidBgs = backgroundUrls
      .map((u) => u.trim())
      .filter((u) => u && isSafeMediaUrl(u));
    const activeBgPool =
      customValidBgs.length > 0
        ? customValidBgs
        : DEFAULT_BACKGROUNDS.map((b) => b.url);

    const shuffledGame = shuffleArray(pool);
    const liveQuestions: LiveQuestion[] = shuffledGame.map((q) => ({
      ...q,
      backgroundImage:
        activeBgPool[Math.floor(Math.random() * activeBgPool.length)],
    }));

    persistGameSettings(currentSettings);
    onStartLiveGame(liveQuestions, currentSettings);
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 border-b border-[#E2E6E3] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-[#0F5C47]">Phòng chuẩn bị trò chơi</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-[#16211E]">
            Cài đặt game đoán chữ
          </h1>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-sm text-[#55635F] tabular-nums">
            Tổng: <strong className="text-[#16211E]">{totalSelectedQuestions}</strong> câu ·{' '}
            <strong className="text-[#16211E]">{secondsPerQuestion}</strong>s/câu
          </span>
          <button
            type="button"
            onClick={handleStartGame}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#0F5C47] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0A4636] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5C47] whitespace-nowrap shrink-0"
          >
            <Play className="h-4 w-4 text-[#E0A93E]" />
            <span>Live Game</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mt-6 rounded-xl border border-[#F0C7C3] bg-[#FEF3F2] px-5 py-3.5 text-sm font-medium text-[#B42318]"
        >
          {errorMsg}
        </div>
      )}

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left Column: Timer + Topics */}
        <div className="space-y-8 lg:col-span-6">
          {/* Timer & Answer Rules */}
          <section className="rounded-2xl border border-[#E2E6E3] bg-white p-6">
            <h2 className="font-display text-xl font-bold text-[#16211E]">
              Thời gian & chấm điểm
            </h2>
            <div className="mt-4">
              <label
                htmlFor="seconds-per-q"
                className="block text-sm font-medium text-[#16211E]"
              >
                Thời gian trả lời mỗi câu hỏi (giây)
              </label>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  id="seconds-per-q"
                  type="number"
                  min={5}
                  max={300}
                  value={secondsPerQuestion}
                  onChange={(e) =>
                    setSecondsPerQuestion(
                      Math.max(5, Math.min(300, parseInt(e.target.value, 10) || 5))
                    )
                  }
                  className="w-24 rounded-lg border border-[#D4DAD6] px-3 py-2 text-center font-mono text-base font-semibold tabular-nums text-[#16211E] focus:border-[#0F5C47] focus:outline-none"
                />
                {TIME_PRESETS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setSecondsPerQuestion(sec)}
                    className={`cursor-pointer rounded-lg border px-3 py-2 text-xs font-semibold tabular-nums transition-colors ${
                      secondsPerQuestion === sec
                        ? 'border-[#0F5C47] bg-[#0F5C47] text-white'
                        : 'border-[#D4DAD6] bg-white text-[#55635F] hover:border-[#0F5C47] hover:text-[#16211E]'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 border-t border-[#EEF0EE] pt-4 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[#16211E]">
                <input
                  type="checkbox"
                  checked={ignoreDiacritics}
                  onChange={(e) => setIgnoreDiacritics(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#0F5C47]"
                />
                <span>Chấp nhận đáp án không dấu</span>
              </label>
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="text-[#55635F]">Chuyển câu sau</span>
                <select
                  value={autoAdvanceDelaySec}
                  onChange={(e) => setAutoAdvanceDelaySec(Number(e.target.value))}
                  className="rounded-lg border border-[#D4DAD6] bg-white px-2.5 py-1.5 text-sm text-[#16211E] tabular-nums focus:border-[#0F5C47] focus:outline-none"
                >
                  <option value={1.5}>1.5 giây</option>
                  <option value={2.5}>2.5 giây</option>
                  <option value={3.5}>3.5 giây</option>
                  <option value={5}>5 giây</option>
                </select>
              </div>
            </div>

            <div className="mt-4 border-t border-[#EEF0EE] pt-4">
              <label className="flex cursor-pointer items-start gap-2.5 text-sm text-[#16211E]">
                <input
                  type="checkbox"
                  checked={revealAnswers}
                  onChange={(e) => setRevealAnswers(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[#0F5C47]"
                />
                <span>
                  <span className="font-medium">
                    Công bố &amp; cho phép xem đáp án
                  </span>
                  <span className="mt-0.5 block text-xs text-[#55635F]">
                    Khi tắt: không hiện đáp án khi hết giờ, trả lời sai, chuyển câu hoặc trong bảng tổng kết.
                  </span>
                </span>
              </label>
            </div>
          </section>

          {/* Topic Selection */}
          <section className="rounded-2xl border border-[#E2E6E3] bg-white p-6">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="font-display text-xl font-bold text-[#16211E]">
                Chọn chủ đề & số câu hỏi
              </h2>
              <span className="text-xs text-[#55635F] tabular-nums">
                {topics.length} chủ đề
              </span>
            </div>
            <p className="mt-1 text-sm text-[#55635F]">
              Hệ thống sẽ bốc ngẫu nhiên đúng số lượng câu tương ứng từ mỗi chủ đề được chọn.
            </p>

            <div className="mt-5 divide-y divide-[#EEF0EE] border-t border-[#E2E6E3]">
              {topics.map((topic) => {
                const avail = availableByTopic.get(topic.id) || 0;
                const sel = topicSelections.find((s) => s.topicId === topic.id);
                const enabled = sel?.enabled ?? false;
                const count = sel?.count ?? 0;

                return (
                  <div
                    key={topic.id}
                    className="flex items-center justify-between gap-4 py-3.5"
                  >
                    <label
                      className={`flex min-w-0 flex-1 items-center gap-3 ${
                        avail === 0 ? 'opacity-50' : 'cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={enabled}
                        disabled={avail === 0}
                        onChange={() => handleToggleTopic(topic.id)}
                        className="h-4 w-4 shrink-0 rounded accent-[#0F5C47]"
                      />
                      <div className="min-w-0">
                        <span className="block truncate font-medium text-[#16211E]">
                          {topic.name}
                        </span>
                        <span className="block text-xs text-[#55635F] tabular-nums">
                          Có sẵn {avail} câu hỏi
                        </span>
                      </div>
                    </label>
                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="number"
                        min={0}
                        max={avail}
                        disabled={avail === 0}
                        aria-label={`Số câu hỏi chủ đề ${topic.name}`}
                        value={count}
                        onChange={(e) => handleCountChange(topic.id, e.target.value)}
                        className="w-18 rounded-lg border border-[#D4DAD6] px-2.5 py-1.5 text-center font-mono text-sm font-semibold tabular-nums text-[#16211E] focus:border-[#0F5C47] focus:outline-none disabled:bg-[#F6F7F5]"
                      />
                      <span className="text-xs text-[#55635F]">câu</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right Column: Backgrounds + Audio */}
        <div className="space-y-8 lg:col-span-6">
          {/* Background Images (up to 5 links) */}
          <section className="rounded-2xl border border-[#E2E6E3] bg-white p-6">
            <h2 className="font-display text-xl font-bold text-[#16211E]">
              Hình nền câu hỏi (tối đa 5 link)
            </h2>
            <p className="mt-1 text-sm text-[#55635F]">
              Để trống để sử dụng 5 hình nền mặc định độ phân giải cao. Mỗi câu hỏi sẽ tự chọn ngẫu nhiên 1 ảnh.
            </p>

            <div className="mt-5 space-y-3">
              {[0, 1, 2, 3, 4].map((idx) => {
                const customVal = backgroundUrls[idx]?.trim() || '';
                const previewSrc =
                  customVal && isSafeMediaUrl(customVal)
                    ? customVal
                    : DEFAULT_BACKGROUNDS[idx].url;

                return (
                  <div key={idx} className="flex items-center gap-3">
                    <div className="h-11 w-18 shrink-0 overflow-hidden rounded-lg bg-[#0D1F1A]">
                      {!failedThumbIdx[idx] ? (
                        <img
                          src={previewSrc}
                          alt={`Xem trước hình nền ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedThumbIdx((prev) => ({ ...prev, [idx]: true }))
                          }
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#0F5C47] to-[#0D1F1A] text-[10px] text-white/70">
                          Ảnh {idx + 1}
                        </div>
                      )}
                    </div>
                    <input
                      type="url"
                      value={backgroundUrls[idx]}
                      onChange={(e) => handleBgUrlChange(idx, e.target.value)}
                      placeholder={`Link ảnh ${idx + 1} (mặc định: ${DEFAULT_BACKGROUNDS[idx].label})`}
                      className="min-w-0 flex-1 rounded-lg border border-[#D4DAD6] px-3 py-2 text-sm text-[#16211E] placeholder:text-[#8C9894] focus:border-[#0F5C47] focus:outline-none"
                    />
                  </div>
                );
              })}
            </div>
          </section>

          {/* Audio MP3 links */}
          <section className="rounded-2xl border border-[#E2E6E3] bg-white p-6">
            <h2 className="font-display text-xl font-bold text-[#16211E]">
              Âm thanh trò chơi (link MP3)
            </h2>
            <p className="mt-1 text-sm text-[#55635F]">
              Dán link file .mp3 trực tiếp hoặc để trống để dùng bộ âm thanh mặc định tích hợp sẵn.
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-[#16211E]">
                  Nhạc nền
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="url"
                    value={bgMusicUrl}
                    onChange={(e) => setBgMusicUrl(e.target.value)}
                    placeholder="Để trống để dùng nhạc nền mặc định"
                    className="min-w-0 flex-1 rounded-lg border border-[#D4DAD6] px-3 py-2 text-sm text-[#16211E] placeholder:text-[#8C9894] focus:border-[#0F5C47] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleToggleAudioPreview('bg')}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D4DAD6] px-3 py-2 text-xs font-semibold text-[#16211E] hover:border-[#0F5C47] whitespace-nowrap shrink-0"
                  >
                    {previewingAudio === 'bg' ? (
                      <>
                        <Square className="h-3.5 w-3.5" />
                        <span>Dừng</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="h-3.5 w-3.5" />
                        <span>Nghe thử</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#16211E]">
                  Nhạc trả lời đúng
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="url"
                    value={correctSoundUrl}
                    onChange={(e) => setCorrectSoundUrl(e.target.value)}
                    placeholder="Để trống để dùng âm thanh mặc định"
                    className="min-w-0 flex-1 rounded-lg border border-[#D4DAD6] px-3 py-2 text-sm text-[#16211E] placeholder:text-[#8C9894] focus:border-[#0F5C47] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleToggleAudioPreview('correct')}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D4DAD6] px-3 py-2 text-xs font-semibold text-[#16211E] hover:border-[#0F5C47] whitespace-nowrap shrink-0"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    <span>Nghe thử</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#16211E]">
                  Nhạc trả lời sai / không trả lời
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="url"
                    value={wrongSoundUrl}
                    onChange={(e) => setWrongSoundUrl(e.target.value)}
                    placeholder="Để trống để dùng âm thanh mặc định"
                    className="min-w-0 flex-1 rounded-lg border border-[#D4DAD6] px-3 py-2 text-sm text-[#16211E] placeholder:text-[#8C9894] focus:border-[#0F5C47] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleToggleAudioPreview('wrong')}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D4DAD6] px-3 py-2 text-xs font-semibold text-[#16211E] hover:border-[#0F5C47] whitespace-nowrap shrink-0"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    <span>Nghe thử</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Bottom mobile-friendly Live Game launch button */}
          <button
            type="button"
            onClick={handleStartGame}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0F5C47] px-6 py-4 text-base font-bold text-white transition-colors hover:bg-[#0A4636]"
          >
            <Play className="h-5 w-5 text-[#E0A93E]" />
            <span>Bắt đầu Live Game ({totalSelectedQuestions} câu hỏi)</span>
          </button>
        </div>
      </div>

      {/* Simple TikTok LIVE & 9:16 Vertical Mode Section */}
      <section className="mt-8 rounded-2xl border border-[#E2E6E3] bg-white p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="flex items-center gap-2 font-display text-xl font-bold text-[#16211E]">
              <Radio className="h-5 w-5 text-[#0F5C47]" />
              <span>Bố cục hiển thị & TikTok LIVE</span>
            </h2>
            <p className="mt-1 text-sm text-[#55635F]">
              Chọn khung dọc 9:16 để phần bình luận TikTok không che chữ, hoặc kết nối cầu nối đọc comment tự động.
            </p>
          </div>

          <div className="inline-flex rounded-lg bg-[#EAECE9] p-1 shrink-0">
            <button
              type="button"
              onClick={() => setLayoutMode('landscape')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                layoutMode === 'landscape'
                  ? 'bg-white text-[#16211E] shadow-xs'
                  : 'text-[#55635F] hover:text-[#16211E]'
              }`}
            >
              <Monitor className="h-3.5 w-3.5" />
              <span>Ngang</span>
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('vertical')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                layoutMode === 'vertical'
                  ? 'bg-white text-[#16211E] shadow-xs'
                  : 'text-[#55635F] hover:text-[#16211E]'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span>Dọc 9:16</span>
            </button>
          </div>
        </div>

        <div className="mt-5 border-t border-[#EEF0EE] pt-5">
          <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-[#16211E]">
            <input
              type="checkbox"
              checked={tiktokEnabled}
              onChange={(e) => setTiktokEnabled(e.target.checked)}
              className="h-4 w-4 rounded accent-[#0F5C47]"
            />
            <span>Tự động chấm điểm từ bình luận TikTok LIVE (tùy chọn)</span>
          </label>

          {tiktokEnabled && (
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#55635F]">
                  Link cầu nối WebSocket (tiktok-bridge)
                </label>
                <input
                  type="text"
                  value={tiktokBridgeUrl}
                  onChange={(e) => setTiktokBridgeUrl(e.target.value)}
                  placeholder="ws://localhost:8080 hoặc wss://ten-app.onrender.com"
                  className="mt-1.5 w-full rounded-lg border border-[#D4DAD6] px-3 py-2 text-sm text-[#16211E] placeholder:text-[#8C9894] focus:border-[#0F5C47] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#55635F]">
                  Username kênh TikTok đang live
                </label>
                <input
                  type="text"
                  value={tiktokUsername}
                  onChange={(e) => setTiktokUsername(e.target.value)}
                  placeholder="Ví dụ: kenh_doan_chu (không cần @)"
                  className="mt-1.5 w-full rounded-lg border border-[#D4DAD6] px-3 py-2 text-sm text-[#16211E] placeholder:text-[#8C9894] focus:border-[#0F5C47] focus:outline-none"
                />
              </div>
              <p className="text-xs leading-relaxed text-[#55635F] md:col-span-2">
                Cách chạy nhanh nhất: mở thư mục <code className="rounded bg-[#F0F2EF] px-1.5 py-0.5 font-mono text-[11px] text-[#16211E]">tiktok-bridge</code> rồi chạy <code className="rounded bg-[#F0F2EF] px-1.5 py-0.5 font-mono text-[11px] text-[#16211E]">npm install && npm start</code> (hoặc đẩy lên Render / Railway theo hướng dẫn trong <code className="rounded bg-[#F0F2EF] px-1.5 py-0.5 font-mono text-[11px] text-[#16211E]">tiktok-bridge/README.md</code>).
              </p>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
