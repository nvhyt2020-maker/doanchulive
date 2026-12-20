import { useCallback, useEffect, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { AdminLogin } from './components/AdminLogin';
import { GameSetupView } from './components/GameSetupView';
import { Header } from './components/Header';
import { HomeView } from './components/HomeView';
import { LiveErrorBoundary } from './components/LiveErrorBoundary';
import { LiveGameView } from './components/LiveGameView';
import { DEFAULT_BACKGROUNDS, DEFAULT_TOPICS, STARTER_QUESTIONS } from './config/defaults';
import { initFirebaseAnalytics } from './config/firebase';
import { loadBank } from './services/dataRepository';
import type {
  AppView,
  GameSettings,
  LiveQuestion,
  Question,
  SyncStatus,
  Topic,
} from './types/game';
import { isSafeMediaUrl, shuffleArray } from './utils/normalize';

export default function App() {
  const [view, setView] = useState<AppView>('home');
  const [isAdminAuthed, setIsAdminAuthed] = useState(false);

  const [topics, setTopics] = useState<Topic[]>(DEFAULT_TOPICS);
  const [questions, setQuestions] = useState<Question[]>(STARTER_QUESTIONS);
  const [loading, setLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({ mode: 'firebase' });

  const [liveQuestions, setLiveQuestions] = useState<LiveQuestion[]>([]);
  const [activeSettings, setActiveSettings] = useState<GameSettings | null>(null);

  useEffect(() => {
    void initFirebaseAnalytics();
    let mounted = true;
    loadBank()
      .then((res) => {
        if (!mounted) return;
        setTopics(res.topics);
        setQuestions(res.questions);
        setSyncStatus(res.status);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  const handleDataChange = useCallback(
    (nextTopics: Topic[], nextQuestions: Question[], status: SyncStatus) => {
      setTopics(nextTopics);
      setQuestions(nextQuestions);
      setSyncStatus(status);
    },
    []
  );

  const handleStartLiveGame = useCallback(
    (selectedQuestions: LiveQuestion[], settings: GameSettings) => {
      setLiveQuestions(selectedQuestions);
      setActiveSettings(settings);
      setView('live');
    },
    []
  );

  const handleReplay = useCallback(() => {
    if (!activeSettings) {
      setView('setup');
      return;
    }
    const pool: Question[] = [];
    for (const sel of activeSettings.topicSelections) {
      if (!sel.enabled || sel.count <= 0) continue;
      const topicQuestions = questions.filter((q) => q.topicId === sel.topicId);
      pool.push(...shuffleArray(topicQuestions).slice(0, sel.count));
    }
    if (pool.length === 0) {
      setView('setup');
      return;
    }

    const customValidBgs = activeSettings.backgroundUrls
      .map((u) => u.trim())
      .filter((u) => u && isSafeMediaUrl(u));
    const activeBgPool =
      customValidBgs.length > 0
        ? customValidBgs
        : DEFAULT_BACKGROUNDS.map((b) => b.url);

    setLiveQuestions(
      shuffleArray(pool).map((q) => ({
        ...q,
        backgroundImage:
          activeBgPool[Math.floor(Math.random() * activeBgPool.length)],
      }))
    );
  }, [activeSettings, questions]);

  if (view === 'live' && activeSettings && liveQuestions.length > 0) {
    return (
      <LiveErrorBoundary onExit={() => setView('setup')}>
        <LiveGameView
          questions={liveQuestions}
          settings={activeSettings}
          onReplay={handleReplay}
          onExit={() => setView('setup')}
        />
      </LiveErrorBoundary>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F7F5] text-[#16211E]">
      <Header currentView={view} onNavigate={setView} />

      <div className="flex-1">
        {loading ? (
          <div className="mx-auto flex max-w-6xl items-center justify-center px-4 py-24 text-sm text-[#55635F]">
            Đang tải ngân hàng câu hỏi...
          </div>
        ) : (
          <>
            {view === 'home' && (
              <HomeView
                topics={topics}
                questionCount={questions.length}
                syncStatus={syncStatus}
                onNavigate={setView}
              />
            )}

            {view === 'admin' && !isAdminAuthed && (
              <AdminLogin
                onSuccess={(status) => {
                  setSyncStatus(status);
                  setIsAdminAuthed(true);
                }}
                onBack={() => setView('home')}
              />
            )}

            {view === 'admin' && isAdminAuthed && (
              <AdminDashboard
                topics={topics}
                questions={questions}
                syncStatus={syncStatus}
                onDataChange={handleDataChange}
                onLogout={() => {
                  setIsAdminAuthed(false);
                  setView('home');
                }}
              />
            )}

            {view === 'setup' && (
              <GameSetupView
                topics={topics}
                questions={questions}
                onStartLiveGame={handleStartLiveGame}
              />
            )}
          </>
        )}
      </div>

      <footer className="border-t border-[#E2E6E3] bg-white py-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 text-xs text-[#55635F] sm:flex-row sm:px-6 lg:px-8">
          <span>Đoán Chữ Studio · Dành cho lớp học, sự kiện & gia đình</span>
          <span>Liên hệ tác giả: 0988.948.882</span>
        </div>
      </footer>
    </div>
  );
}