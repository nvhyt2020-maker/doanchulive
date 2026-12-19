import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Download,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { FIRESTORE_RULES_TEMPLATE } from '../config/defaults';
import { FIREBASE_PROJECT_ID } from '../config/firebase';
import {
  appendQuestions,
  createQuestionId,
  createTopicFromName,
  removeQuestion,
  removeTopicWithQuestions,
  saveSingleQuestion,
  saveTopic,
  syncLocalToFirebase,
  updateAdminCredentials,
} from '../services/dataRepository';
import type {
  ParsedQuestionDraft,
  Question,
  SyncStatus,
  Topic,
} from '../types/game';
import {
  extractTextFromFile,
  parseQuestionsFromText,
  SAMPLE_IMPORT_TEXT,
} from '../utils/wordParser';
import { slugifyVietnamese } from '../utils/normalize';

type AdminTab = 'topics' | 'questions' | 'account';

interface AdminDashboardProps {
  topics: Topic[];
  questions: Question[];
  syncStatus: SyncStatus;
  onDataChange: (topics: Topic[], questions: Question[], status: SyncStatus) => void;
  onLogout: () => void;
}

export function AdminDashboard({
  topics,
  questions,
  syncStatus,
  onDataChange,
  onLogout,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('questions');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Topics state
  const [newTopicName, setNewTopicName] = useState('');
  const [confirmDeleteTopicId, setConfirmDeleteTopicId] = useState<string | null>(null);
  const [deletingTopicId, setDeletingTopicId] = useState<string | null>(null);

  // Question import state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importText, setImportText] = useState('');
  const [drafts, setDrafts] = useState<ParsedQuestionDraft[]>([]);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);

  // Question bank filter & manual add
  const [filterTopicId, setFilterTopicId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [manualText, setManualText] = useState('');
  const [manualTopicId, setManualTopicId] = useState<string>(topics[0]?.id || '');
  const [manualAnswers, setManualAnswers] = useState('');

  // Account update state (no hints/placeholders revealing credentials)
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [updatingAccount, setUpdatingAccount] = useState(false);
  const [copiedRules, setCopiedRules] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);

  const countByTopic = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of questions) {
      map.set(q.topicId, (map.get(q.topicId) || 0) + 1);
    }
    return map;
  }, [questions]);

  const filteredQuestions = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    return questions.filter((q) => {
      if (filterTopicId !== 'all' && q.topicId !== filterTopicId) return false;
      if (!term) return true;
      return (
        q.text.toLowerCase().includes(term) ||
        q.topicName.toLowerCase().includes(term) ||
        q.answers.some((a) => a.toLowerCase().includes(term))
      );
    });
  }, [questions, filterTopicId, searchQuery]);

  const showNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
  };

  // --- Topic handlers ---
  const handleAddTopic = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newTopicName.trim();
    if (!trimmed) return;
    const id = slugifyVietnamese(trimmed);
    if (topics.some((t) => t.id === id)) {
      showNotice('error', `Chủ đề "${trimmed}" đã tồn tại.`);
      return;
    }
    const topic = createTopicFromName(trimmed);
    const status = await saveTopic(topic);
    onDataChange([...topics, topic], questions, status);
    setNewTopicName('');
    showNotice('success', `Đã thêm chủ đề "${trimmed}".`);
  };

  const handleToggleDefaultTopic = async (topic: Topic) => {
    const updatedTopic: Topic = {
      ...topic,
      defaultSelected: !topic.defaultSelected,
    };
    const status = await saveTopic(updatedTopic);
    onDataChange(
      topics.map((t) => (t.id === topic.id ? updatedTopic : t)),
      questions,
      status
    );
  };

  const handleRequestDeleteTopic = (topic: Topic) => {
    const count = countByTopic.get(topic.id) || 0;
    if (count > 0) {
      setConfirmDeleteTopicId(topic.id);
      return;
    }
    void handleConfirmDeleteTopic(topic);
  };

  const handleConfirmDeleteTopic = async (topic: Topic) => {
    setDeletingTopicId(topic.id);
    setConfirmDeleteTopicId(null);
    try {
      const relatedIds = questions
        .filter((q) => q.topicId === topic.id)
        .map((q) => q.id);
      const status = await removeTopicWithQuestions(topic.id, relatedIds);
      const nextTopics = topics.filter((t) => t.id !== topic.id);
      const nextQuestions =
        relatedIds.length > 0
          ? questions.filter((q) => q.topicId !== topic.id)
          : questions;

      if (filterTopicId === topic.id) {
        setFilterTopicId('all');
      }
      if (manualTopicId === topic.id) {
        setManualTopicId(nextTopics[0]?.id || '');
      }

      onDataChange(nextTopics, nextQuestions, status);
      showNotice(
        'success',
        relatedIds.length > 0
          ? `Đã xóa chủ đề "${topic.name}" cùng ${relatedIds.length} câu hỏi.`
          : `Đã xóa chủ đề "${topic.name}".`
      );
    } finally {
      setDeletingTopicId(null);
    }
  };

  // --- Word Import handlers ---
  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsing(true);
    setNotice(null);
    try {
      const text = await extractTextFromFile(file);
      setImportText(text);
      const parsed = parseQuestionsFromText(text);
      setDrafts(parsed);
      if (parsed.length === 0) {
        showNotice(
          'error',
          'Không tìm thấy câu hỏi hợp lệ trong file. Hãy kiểm tra đúng định dạng Câu / Chủ đề / Đáp án.'
        );
      } else {
        const validCount = parsed.filter((d) => d.isValid).length;
        showNotice(
          'success',
          `Đã đọc ${file.name}: ${validCount}/${parsed.length} câu hỏi hợp lệ sẵn sàng ghi tiếp.`
        );
      }
    } catch (err) {
      showNotice(
        'error',
        err instanceof Error ? err.message : 'Không thể đọc file vừa chọn.'
      );
    } finally {
      setParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleParseText = () => {
    const parsed = parseQuestionsFromText(importText);
    setDrafts(parsed);
    if (parsed.length === 0) {
      showNotice('error', 'Vui lòng dán nội dung câu hỏi đúng định dạng trước khi phân tích.');
      return;
    }
    const validCount = parsed.filter((d) => d.isValid).length;
    showNotice(
      'success',
      `Phân tích xong ${validCount}/${parsed.length} câu hỏi hợp lệ.`
    );
  };

  const handleAppendImport = async () => {
    const validDrafts = drafts.filter((d) => d.isValid);
    if (validDrafts.length === 0) return;

    setImporting(true);
    try {
      const topicMap = new Map<string, Topic>();
      topics.forEach((t) => topicMap.set(t.id, t));
      const newTopics: Topic[] = [];

      const now = Date.now();
      const newQuestions: Question[] = validDrafts.map((d, idx) => {
        const tId = slugifyVietnamese(d.topicName);
        let existingTopic = topicMap.get(tId);
        if (!existingTopic) {
          existingTopic = {
            id: tId,
            name: d.topicName.trim(),
            defaultSelected: true,
            createdAt: now + idx,
          };
          topicMap.set(tId, existingTopic);
          newTopics.push(existingTopic);
        }

        return {
          id: `${createQuestionId()}-${idx}`,
          text: d.text,
          topicId: existingTopic.id,
          topicName: existingTopic.name,
          answers: d.answers,
          createdAt: now + idx,
        };
      });

      const status = await appendQuestions(newQuestions, newTopics);
      onDataChange(
        [...topics, ...newTopics],
        [...questions, ...newQuestions],
        status
      );
      setDrafts([]);
      setImportText('');
      showNotice(
        'success',
        `Đã ghi tiếp ${newQuestions.length} câu hỏi vào ngân hàng${
          newTopics.length > 0 ? ` và tự tạo ${newTopics.length} chủ đề mới` : ''
        }.`
      );
    } finally {
      setImporting(false);
    }
  };

  const handleManualAddQuestion = async (e: FormEvent) => {
    e.preventDefault();
    const text = manualText.trim();
    const answers = manualAnswers
      .split('|')
      .map((a) => a.trim())
      .filter(Boolean);
    const topic = topics.find((t) => t.id === manualTopicId) || topics[0];

    if (!text || !topic || answers.length === 0) {
      showNotice('error', 'Vui lòng nhập nội dung câu hỏi, chọn chủ đề và nhập ít nhất 1 đáp án.');
      return;
    }

    const q: Question = {
      id: createQuestionId(),
      text,
      topicId: topic.id,
      topicName: topic.name,
      answers,
      createdAt: Date.now(),
    };
    const status = await saveSingleQuestion(q);
    onDataChange(topics, [...questions, q], status);
    setManualText('');
    setManualAnswers('');
    showNotice('success', 'Đã thêm câu hỏi mới vào ngân hàng.');
  };

  const handleDeleteQuestion = async (questionId: string) => {
    const status = await removeQuestion(questionId);
    onDataChange(
      topics,
      questions.filter((q) => q.id !== questionId),
      status
    );
  };

  const handleExportJson = () => {
    const payload = JSON.stringify({ topics, questions }, null, 2);
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ngan-hang-doan-chu-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // --- Account & Firebase handlers ---
  const handleUpdateCredentials = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      showNotice('error', 'Mật khẩu mới nhập lại không khớp.');
      return;
    }
    setUpdatingAccount(true);
    try {
      const res = await updateAdminCredentials(currentPassword, newPhone, newPassword);
      if (!res.ok) {
        showNotice('error', res.error || 'Không thể cập nhật thông tin.');
        return;
      }
      if (res.status) {
        onDataChange(topics, questions, res.status);
      }
      setCurrentPassword('');
      setNewPhone('');
      setNewPassword('');
      setConfirmPassword('');
      showNotice(
        'success',
        `Đã cập nhật số điện thoại (${res.maskedPhone || 'mới'}) và mật khẩu quản trị.`
      );
    } finally {
      setUpdatingAccount(false);
    }
  };

  const handleCopyRules = async () => {
    try {
      await navigator.clipboard.writeText(FIRESTORE_RULES_TEMPLATE);
      setCopiedRules(true);
      setTimeout(() => setCopiedRules(false), 2000);
    } catch {
      showNotice('error', 'Không thể tự sao chép. Hãy chọn và copy thủ công.');
    }
  };

  const handleForceSyncFirebase = async () => {
    setSyncingAll(true);
    try {
      const status = await syncLocalToFirebase(topics, questions);
      onDataChange(topics, questions, status);
      if (status.mode === 'firebase') {
        showNotice('success', 'Đã đồng bộ toàn bộ chủ đề và ngân hàng câu hỏi lên Firebase.');
      } else {
        showNotice('error', status.message || 'Đồng bộ Firebase thất bại.');
      }
    } finally {
      setSyncingAll(false);
    }
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 border-b border-[#E2E6E3] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-[#55635F] tabular-nums">
            Quản trị ngân hàng · {topics.length} chủ đề · {questions.length} câu hỏi
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold text-[#16211E]">
            Bảng điều khiển Admin
          </h1>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-lg border border-[#D4DAD6] bg-white px-4 py-2 text-sm font-medium text-[#16211E] transition-colors hover:border-[#16211E] whitespace-nowrap shrink-0"
        >
          <LogOut className="h-4 w-4" />
          <span>Đăng xuất</span>
        </button>
      </div>

      {/* Sync warning banner if Firestore denied permission */}
      {syncStatus.mode === 'local-fallback' && (
        <div className="mt-6 rounded-xl border border-[#E2D4B7] bg-[#FBF8F1] px-5 py-4 text-sm text-[#5C4415]">
          <p className="font-semibold">Chế độ tạm lưu cục bộ</p>
          <p className="mt-1 leading-relaxed">{syncStatus.message}</p>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className={`mt-5 rounded-xl px-5 py-3.5 text-sm font-medium ${
            notice.type === 'success'
              ? 'border border-[#BFD9CE] bg-[#EFF7F3] text-[#0F5C47]'
              : 'border border-[#F0C7C3] bg-[#FEF3F2] text-[#B42318]'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Segmented Tabs */}
      <div className="mt-6 inline-flex flex-wrap gap-1 rounded-xl bg-[#EAECE9] p-1">
        {(
          [
            { id: 'questions', label: 'Import & Câu hỏi' },
            { id: 'topics', label: 'Quản lý chủ đề' },
            { id: 'account', label: 'Tài khoản & Firebase' },
          ] as { id: AdminTab; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setActiveTab(tab.id);
              setNotice(null);
            }}
            className={`cursor-pointer rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === tab.id
                ? 'bg-white text-[#16211E] shadow-xs'
                : 'text-[#55635F] hover:text-[#16211E]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Import & Questions */}
      {activeTab === 'questions' && (
        <div className="mt-8 space-y-10">
          {/* Word Import Panel */}
          <section className="rounded-2xl border border-[#E2E6E3] bg-white p-6 sm:p-7">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="font-display text-xl font-bold text-[#16211E]">
                  Import câu hỏi từ file Word (ghi tiếp)
                </h2>
                <p className="mt-1 text-sm text-[#55635F]">
                  Hỗ trợ file .docx hoặc .txt. Câu hỏi mới sẽ được nối tiếp vào ngân hàng hiện có, không xóa dữ liệu cũ.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setImportText(SAMPLE_IMPORT_TEXT);
                    setDrafts(parseQuestionsFromText(SAMPLE_IMPORT_TEXT));
                  }}
                  className="cursor-pointer rounded-lg border border-[#D4DAD6] bg-white px-3.5 py-2 text-sm font-medium text-[#16211E] transition-colors hover:border-[#0F5C47] whitespace-nowrap"
                >
                  Chèn mẫu chuẩn
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={parsing}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#0F5C47] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0A4636] disabled:opacity-60 whitespace-nowrap"
                >
                  <Upload className="h-4 w-4" />
                  <span>{parsing ? 'Đang đọc...' : 'Chọn file Word / TXT'}</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".docx,.txt"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <label
                  htmlFor="import-raw-text"
                  className="block text-sm font-medium text-[#16211E]"
                >
                  Nội dung đọc từ file hoặc dán trực tiếp
                </label>
                <textarea
                  id="import-raw-text"
                  rows={8}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder={`Câu 1. Ghép từ từ các chữ gợi ý sau: M/A/I/M/A/I\nChủ đề: Ghép chữ\nĐáp án: Mỉa mai | Mai mai`}
                  className="mt-2 block w-full rounded-xl border border-[#D4DAD6] bg-[#FAFBF9] p-3.5 font-mono text-xs leading-relaxed text-[#16211E] focus:border-[#0F5C47] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5C47]/20"
                />
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleParseText}
                    className="cursor-pointer rounded-lg border border-[#0F5C47] px-4 py-2 text-sm font-semibold text-[#0F5C47] transition-colors hover:bg-[#EDF4F1] whitespace-nowrap"
                  >
                    Phân tích nội dung
                  </button>
                  {drafts.length > 0 && (
                    <button
                      type="button"
                      onClick={handleAppendImport}
                      disabled={importing || drafts.every((d) => !d.isValid)}
                      className="cursor-pointer rounded-lg bg-[#0F5C47] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0A4636] disabled:opacity-50 whitespace-nowrap"
                    >
                      {importing
                        ? 'Đang ghi tiếp...'
                        : `Ghi tiếp ${drafts.filter((d) => d.isValid).length} câu hợp lệ`}
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-xl bg-[#F6F7F5] p-4 text-xs leading-relaxed text-[#55635F] lg:col-span-5">
                <p className="font-semibold text-[#16211E]">Quy tắc định dạng Word</p>
                <pre className="mt-2 whitespace-pre-wrap font-mono text-[11px] text-[#3A4643]">
{`Câu 1. Ghép từ từ các chữ gợi ý sau: M/A/I/M/A/I
Chủ đề: Ghép chữ
Đáp án: Mỉa mai | Mai mai

Câu 2. Điền từ còn thiếu vào câu tục ngữ sau: Có công mài sắt có ngày nên ....?
Chủ đề: Ca dao tục ngữ
Đáp án: Kim`}
                </pre>
                <p className="mt-3">
                  Các đáp án đúng cách nhau bằng dấu gạch đứng <strong className="text-[#16211E]">|</strong>. Chủ đề chưa có sẽ được tự động tạo thêm khi ghi tiếp.
                </p>
              </div>
            </div>

            {drafts.length > 0 && (
              <div className="mt-6 overflow-x-auto border-t border-[#E2E6E3] pt-5">
                <p className="mb-3 text-sm font-semibold text-[#16211E] tabular-nums">
                  Xem trước {drafts.length} câu hỏi vừa phân tích
                </p>
                <table className="w-full min-w-[600px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E6E3] text-xs font-semibold text-[#55635F]">
                      <th className="py-2 pr-4">STT</th>
                      <th className="py-2 pr-4">Câu hỏi</th>
                      <th className="py-2 pr-4">Chủ đề</th>
                      <th className="py-2 pr-4">Đáp án</th>
                      <th className="py-2">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF0EE]">
                    {drafts.map((d, idx) => (
                      <tr key={d.tempId}>
                        <td className="py-2.5 pr-4 tabular-nums text-[#55635F]">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 pr-4 text-[#16211E]">{d.text || '—'}</td>
                        <td className="py-2.5 pr-4 text-[#55635F]">
                          {d.topicName || '—'}
                        </td>
                        <td className="py-2.5 pr-4 text-[#0F5C47]">
                          {d.answers.join(' | ') || '—'}
                        </td>
                        <td className="py-2.5 whitespace-nowrap">
                          {d.isValid ? (
                            <span className="font-medium text-[#0F5C47]">Hợp lệ</span>
                          ) : (
                            <span className="font-medium text-[#B42318]">
                              {d.issue}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Manual Quick Add */}
          <section className="rounded-2xl border border-[#E2E6E3] bg-white p-6 sm:p-7">
            <h2 className="font-display text-xl font-bold text-[#16211E]">
              Thêm nhanh 1 câu hỏi
            </h2>
            <form
              onSubmit={handleManualAddQuestion}
              className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-12"
            >
              <div className="md:col-span-5">
                <label className="block text-xs font-medium text-[#55635F]">
                  Nội dung câu hỏi
                </label>
                <input
                  type="text"
                  value={manualText}
                  onChange={(e) => setManualText(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D4DAD6] px-3 py-2 text-sm text-[#16211E] focus:border-[#0F5C47] focus:outline-none"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-[#55635F]">
                  Chủ đề
                </label>
                <select
                  value={manualTopicId}
                  onChange={(e) => setManualTopicId(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D4DAD6] bg-white px-3 py-2 text-sm text-[#16211E] focus:border-[#0F5C47] focus:outline-none"
                >
                  {topics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-4">
                <label className="block text-xs font-medium text-[#55635F]">
                  Đáp án (cách nhau dấu |)
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="text"
                    value={manualAnswers}
                    onChange={(e) => setManualAnswers(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DAD6] px-3 py-2 text-sm text-[#16211E] focus:border-[#0F5C47] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#0F5C47] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0A4636] whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Thêm</span>
                  </button>
                </div>
              </div>
            </form>
          </section>

          {/* Existing Question Bank */}
          <section className="rounded-2xl border border-[#E2E6E3] bg-white p-6 sm:p-7">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="font-display text-xl font-bold text-[#16211E] tabular-nums">
                Ngân hàng câu hỏi ({filteredQuestions.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#7B8884]" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm câu hỏi, đáp án..."
                    className="w-52 rounded-lg border border-[#D4DAD6] py-2 pr-3 pl-9 text-sm text-[#16211E] focus:border-[#0F5C47] focus:outline-none"
                  />
                </div>
                <select
                  value={filterTopicId}
                  onChange={(e) => setFilterTopicId(e.target.value)}
                  className="rounded-lg border border-[#D4DAD6] bg-white px-3 py-2 text-sm text-[#16211E] focus:border-[#0F5C47] focus:outline-none"
                >
                  <option value="all">Tất cả chủ đề</option>
                  {topics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({countByTopic.get(t.id) || 0})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D4DAD6] bg-white px-3.5 py-2 text-sm font-medium text-[#16211E] hover:border-[#0F5C47] whitespace-nowrap"
                >
                  <Download className="h-4 w-4" />
                  <span>Xuất JSON</span>
                </button>
              </div>
            </div>

            {filteredQuestions.length === 0 ? (
              <p className="py-10 text-center text-sm text-[#55635F]">
                Không có câu hỏi nào phù hợp bộ lọc hiện tại.
              </p>
            ) : (
              <div className="mt-5 overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E6E3] text-xs font-semibold text-[#55635F]">
                      <th className="py-2.5 pr-4">#</th>
                      <th className="py-2.5 pr-4">Nội dung câu hỏi</th>
                      <th className="py-2.5 pr-4">Chủ đề</th>
                      <th className="py-2.5 pr-4">Đáp án đúng</th>
                      <th className="py-2.5 text-right">Xóa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF0EE]">
                    {filteredQuestions.map((q, idx) => (
                      <tr key={q.id} className="hover:bg-[#FAFBF9]">
                        <td className="py-3 pr-4 tabular-nums text-[#55635F]">
                          {idx + 1}
                        </td>
                        <td className="py-3 pr-4 text-[#16211E]">{q.text}</td>
                        <td className="py-3 pr-4 text-[#55635F] whitespace-nowrap">
                          {q.topicName}
                        </td>
                        <td className="py-3 pr-4 font-medium text-[#0F5C47]">
                          {q.answers.join(' | ')}
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteQuestion(q.id)}
                            aria-label="Xóa câu hỏi"
                            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#7B8884] transition-colors hover:bg-[#FEF3F2] hover:text-[#B42318]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Tab 2: Topics */}
      {activeTab === 'topics' && (
        <section className="mt-8 rounded-2xl border border-[#E2E6E3] bg-white p-6 sm:p-7">
          <h2 className="font-display text-xl font-bold text-[#16211E]">
            Danh sách chủ đề
          </h2>
          <p className="mt-1 text-sm text-[#55635F]">
            Các chủ đề có đánh dấu mặc định sẽ được tích chọn sẵn khi người chơi mở mục Tạo game.
          </p>

          <form onSubmit={handleAddTopic} className="mt-5 flex max-w-lg gap-2">
            <input
              type="text"
              value={newTopicName}
              onChange={(e) => setNewTopicName(e.target.value)}
              placeholder="Tên chủ đề mới..."
              className="flex-1 rounded-lg border border-[#D4DAD6] px-3.5 py-2.5 text-sm text-[#16211E] focus:border-[#0F5C47] focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0F5C47] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0A4636] whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Thêm chủ đề</span>
            </button>
          </form>

          <div className="mt-6 divide-y divide-[#EEF0EE] border-t border-[#E2E6E3]">
            {topics.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#55635F]">
                Chưa có chủ đề nào. Hãy thêm chủ đề mới ở ô phía trên.
              </p>
            ) : (
              topics.map((topic) => {
                const count = countByTopic.get(topic.id) || 0;
                const isConfirming = confirmDeleteTopicId === topic.id;
                const isDeleting = deletingTopicId === topic.id;

                return (
                  <div key={topic.id} className="py-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <label className="flex cursor-pointer items-center gap-3">
                        <input
                          type="checkbox"
                          checked={topic.defaultSelected}
                          onChange={() => handleToggleDefaultTopic(topic)}
                          className="h-4 w-4 rounded border-[#D4DAD6] accent-[#0F5C47]"
                        />
                        <span className="font-medium text-[#16211E]">
                          {topic.name}
                        </span>
                        <span className="text-xs text-[#55635F] tabular-nums">
                          · {count} câu hỏi
                        </span>
                        {topic.defaultSelected && (
                          <span className="text-xs text-[#0F5C47]">
                            · Mặc định chọn
                          </span>
                        )}
                      </label>

                      {!isConfirming ? (
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => handleRequestDeleteTopic(topic)}
                          className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#7B8884] transition-colors hover:bg-[#FEF3F2] hover:text-[#B42318] disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>{isDeleting ? 'Đang xóa...' : 'Xóa'}</span>
                        </button>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => void handleConfirmDeleteTopic(topic)}
                            className="cursor-pointer rounded-lg bg-[#B42318] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#912018] disabled:opacity-50 whitespace-nowrap"
                          >
                            Xóa chủ đề & {count} câu
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTopicId(null)}
                            className="cursor-pointer rounded-lg border border-[#D4DAD6] bg-white px-3 py-1.5 text-xs font-medium text-[#16211E] hover:bg-[#F6F7F5] whitespace-nowrap"
                          >
                            Hủy
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* Tab 3: Account & Firebase */}
      {activeTab === 'account' && (
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <section className="rounded-2xl border border-[#E2E6E3] bg-white p-6 sm:p-7 lg:col-span-5">
            <h2 className="font-display text-xl font-bold text-[#16211E]">
              Đổi số điện thoại & mật khẩu
            </h2>
            <p className="mt-1 text-sm text-[#55635F]">
              Thông tin mới được băm bảo mật (SHA-256 + salt) và lưu lên Firebase Firestore.
            </p>
            <form
              onSubmit={handleUpdateCredentials}
              autoComplete="off"
              className="mt-5 space-y-4"
            >
              <div>
                <label
                  htmlFor="current-pass"
                  className="block text-sm font-medium text-[#16211E]"
                >
                  Mật khẩu hiện tại
                </label>
                <input
                  id="current-pass"
                  type="password"
                  autoComplete="new-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D4DAD6] px-3.5 py-2.5 text-sm text-[#16211E] focus:border-[#0F5C47] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="new-phone"
                  className="block text-sm font-medium text-[#16211E]"
                >
                  Số điện thoại mới
                </label>
                <input
                  id="new-phone"
                  type="tel"
                  autoComplete="off"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D4DAD6] px-3.5 py-2.5 text-sm text-[#16211E] focus:border-[#0F5C47] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="new-pass"
                  className="block text-sm font-medium text-[#16211E]"
                >
                  Mật khẩu mới
                </label>
                <input
                  id="new-pass"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D4DAD6] px-3.5 py-2.5 text-sm text-[#16211E] focus:border-[#0F5C47] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="confirm-pass"
                  className="block text-sm font-medium text-[#16211E]"
                >
                  Nhập lại mật khẩu mới
                </label>
                <input
                  id="confirm-pass"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D4DAD6] px-3.5 py-2.5 text-sm text-[#16211E] focus:border-[#0F5C47] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={updatingAccount}
                className="w-full cursor-pointer rounded-lg bg-[#0F5C47] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0A4636] disabled:opacity-60"
              >
                {updatingAccount ? 'Đang lưu...' : 'Lưu thông tin mới'}
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-[#E2E6E3] bg-white p-6 sm:p-7 lg:col-span-7">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-xl font-bold text-[#16211E]">
                  Đồng bộ Firebase ({FIREBASE_PROJECT_ID})
                </h2>
                <p className="mt-1 text-sm text-[#55635F]">
                  {syncStatus.mode === 'firebase'
                    ? 'Đang kết nối và ghi dữ liệu trực tiếp lên Cloud Firestore.'
                    : 'Cần mở quyền Firestore Rules trong Firebase Console để đồng bộ trực tuyến.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleForceSyncFirebase}
                disabled={syncingAll}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#0F5C47] px-3.5 py-2 text-sm font-semibold text-[#0F5C47] hover:bg-[#EDF4F1] disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`h-4 w-4 ${syncingAll ? 'animate-spin' : ''}`} />
                <span>Đồng bộ ngay</span>
              </button>
            </div>

            <div className="mt-5">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-[#16211E]">
                  Mẫu Firestore Rules cần dán vào Firebase Console
                </p>
                <button
                  type="button"
                  onClick={handleCopyRules}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-[#0F5C47] hover:underline"
                >
                  {copiedRules ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Đã sao chép</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Sao chép Rules</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="mt-2 overflow-x-auto rounded-xl bg-[#10231E] p-4 font-mono text-xs leading-relaxed text-[#D8E7E1]">
                {FIRESTORE_RULES_TEMPLATE}
              </pre>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
