import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { getFirebaseDb } from '../config/firebase';
import {
  DEFAULT_ADMIN_RECORD,
  DEFAULT_TOPICS,
  STARTER_QUESTIONS,
} from '../config/defaults';
import type {
  AdminRecord,
  GameSettings,
  Question,
  SyncStatus,
  Topic,
} from '../types/game';
import { generateSalt, hashWithSalt, maskPhoneNumber } from '../utils/crypto';
import { slugifyVietnamese } from '../utils/normalize';

const STORAGE_KEYS = {
  topics: 'gdcp_topics_v1',
  questions: 'gdcp_questions_v1',
  admin: 'gdcp_admin_v1',
  gameSettings: 'gdcp_game_settings_v1',
};

const COLLECTIONS = {
  topics: 'topics',
  questions: 'questions',
  settings: 'settings',
};

const ADMIN_DOC_ID = 'admin';
const BANK_META_DOC_ID = 'bank_meta';

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function describeFirebaseError(err: unknown): { code: string; message: string } {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : 'unknown';

  if (code === 'permission-denied') {
    return {
      code,
      message:
        'Firestore Rules đang chặn đọc/ghi. Hãy cập nhật Rules trong Firebase Console (xem mục Tài khoản & Firebase trong Admin). Dữ liệu tạm lưu cục bộ trên trình duyệt.',
    };
  }
  return {
    code,
    message:
      'Chưa kết nối được Firebase Firestore. Hệ thống đang tạm sử dụng bộ nhớ cục bộ.',
  };
}

export interface LoadedBank {
  topics: Topic[];
  questions: Question[];
  status: SyncStatus;
}

/**
 * Loads topics and questions from Firestore, falling back cleanly to localStorage
 * if Firestore rules deny access or network is unavailable.
 */
export async function loadBank(): Promise<LoadedBank> {
  try {
    const db = getFirebaseDb();
    const [topicsSnap, questionsSnap, metaSnap] = await Promise.all([
      getDocs(collection(db, COLLECTIONS.topics)),
      getDocs(collection(db, COLLECTIONS.questions)),
      getDoc(doc(db, COLLECTIONS.settings, BANK_META_DOC_ID)),
    ]);

    let topics: Topic[] = topicsSnap.docs
      .map((d) => d.data() as Topic)
      .filter((t) => t && t.id && t.name)
      .sort((a, b) => a.createdAt - b.createdAt);

    let questions: Question[] = questionsSnap.docs
      .map((d) => d.data() as Question)
      .filter((q) => q && q.id && q.text)
      .sort((a, b) => a.createdAt - b.createdAt);

    const alreadySeeded = metaSnap.exists();

    // Seed initial defaults ONLY on a brand-new database that has never been initialized
    if (!alreadySeeded && topics.length === 0 && questions.length === 0) {
      topics = DEFAULT_TOPICS;
      questions = STARTER_QUESTIONS;
      const batch = writeBatch(db);
      for (const t of topics) {
        batch.set(doc(db, COLLECTIONS.topics, t.id), t);
      }
      for (const q of questions) {
        batch.set(doc(db, COLLECTIONS.questions, q.id), q);
      }
      batch.set(doc(db, COLLECTIONS.settings, BANK_META_DOC_ID), {
        seeded: true,
        updatedAt: Date.now(),
      });
      await batch.commit();
    } else if (!alreadySeeded && (topics.length > 0 || questions.length > 0)) {
      await setDoc(doc(db, COLLECTIONS.settings, BANK_META_DOC_ID), {
        seeded: true,
        updatedAt: Date.now(),
      });
    }

    writeLocal(STORAGE_KEYS.topics, topics);
    writeLocal(STORAGE_KEYS.questions, questions);

    return {
      topics,
      questions,
      status: {
        mode: 'firebase',
        lastSyncedAt: Date.now(),
      },
    };
  } catch (err) {
    const info = describeFirebaseError(err);
    const localTopics = readLocal<Topic[]>(STORAGE_KEYS.topics, DEFAULT_TOPICS);
    const localQuestions = readLocal<Question[]>(
      STORAGE_KEYS.questions,
      STARTER_QUESTIONS
    );
    return {
      topics: localTopics,
      questions: localQuestions,
      status: {
        mode: 'local-fallback',
        code: info.code,
        message: info.message,
      },
    };
  }
}

export async function saveTopic(
  topic: Topic
): Promise<SyncStatus> {
  const existing = readLocal<Topic[]>(STORAGE_KEYS.topics, DEFAULT_TOPICS);
  const updated = existing.some((t) => t.id === topic.id)
    ? existing.map((t) => (t.id === topic.id ? topic : t))
    : [...existing, topic];
  writeLocal(STORAGE_KEYS.topics, updated);

  try {
    const db = getFirebaseDb();
    await setDoc(doc(db, COLLECTIONS.topics, topic.id), topic);
    return { mode: 'firebase', lastSyncedAt: Date.now() };
  } catch (err) {
    const info = describeFirebaseError(err);
    return { mode: 'local-fallback', code: info.code, message: info.message };
  }
}

export async function removeTopic(topicId: string): Promise<SyncStatus> {
  return removeTopicWithQuestions(topicId, []);
}

export async function removeTopicWithQuestions(
  topicId: string,
  questionIds: string[]
): Promise<SyncStatus> {
  const existingTopics = readLocal<Topic[]>(STORAGE_KEYS.topics, DEFAULT_TOPICS);
  writeLocal(
    STORAGE_KEYS.topics,
    existingTopics.filter((t) => t.id !== topicId)
  );

  if (questionIds.length > 0) {
    const idSet = new Set(questionIds);
    const existingQuestions = readLocal<Question[]>(
      STORAGE_KEYS.questions,
      STARTER_QUESTIONS
    );
    writeLocal(
      STORAGE_KEYS.questions,
      existingQuestions.filter((q) => q.topicId !== topicId && !idSet.has(q.id))
    );
  }

  try {
    const db = getFirebaseDb();
    const CHUNK_SIZE = 400;

    // Delete topic document first
    await deleteDoc(doc(db, COLLECTIONS.topics, topicId));

    // Delete associated questions in batches
    for (let i = 0; i < questionIds.length; i += CHUNK_SIZE) {
      const slice = questionIds.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const qId of slice) {
        batch.delete(doc(db, COLLECTIONS.questions, qId));
      }
      await batch.commit();
    }

    return { mode: 'firebase', lastSyncedAt: Date.now() };
  } catch (err) {
    const info = describeFirebaseError(err);
    return { mode: 'local-fallback', code: info.code, message: info.message };
  }
}

export async function appendQuestions(
  newQuestions: Question[],
  autoTopics: Topic[]
): Promise<SyncStatus> {
  const existingTopics = readLocal<Topic[]>(STORAGE_KEYS.topics, DEFAULT_TOPICS);
  const mergedTopics = [...existingTopics];
  for (const t of autoTopics) {
    if (!mergedTopics.some((m) => m.id === t.id)) {
      mergedTopics.push(t);
    }
  }
  writeLocal(STORAGE_KEYS.topics, mergedTopics);

  const existingQuestions = readLocal<Question[]>(
    STORAGE_KEYS.questions,
    STARTER_QUESTIONS
  );
  writeLocal(STORAGE_KEYS.questions, [...existingQuestions, ...newQuestions]);

  try {
    const db = getFirebaseDb();
    const CHUNK_SIZE = 400;

    // Write any newly detected topics first
    if (autoTopics.length > 0) {
      const topicBatch = writeBatch(db);
      for (const t of autoTopics) {
        topicBatch.set(doc(db, COLLECTIONS.topics, t.id), t);
      }
      await topicBatch.commit();
    }

    // Append questions in Firestore-safe batches
    for (let i = 0; i < newQuestions.length; i += CHUNK_SIZE) {
      const slice = newQuestions.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const q of slice) {
        batch.set(doc(db, COLLECTIONS.questions, q.id), q);
      }
      await batch.commit();
    }

    return { mode: 'firebase', lastSyncedAt: Date.now() };
  } catch (err) {
    const info = describeFirebaseError(err);
    return { mode: 'local-fallback', code: info.code, message: info.message };
  }
}

export async function saveSingleQuestion(
  question: Question
): Promise<SyncStatus> {
  const existing = readLocal<Question[]>(
    STORAGE_KEYS.questions,
    STARTER_QUESTIONS
  );
  const updated = existing.some((q) => q.id === question.id)
    ? existing.map((q) => (q.id === question.id ? question : q))
    : [...existing, question];
  writeLocal(STORAGE_KEYS.questions, updated);

  try {
    const db = getFirebaseDb();
    await setDoc(doc(db, COLLECTIONS.questions, question.id), question);
    return { mode: 'firebase', lastSyncedAt: Date.now() };
  } catch (err) {
    const info = describeFirebaseError(err);
    return { mode: 'local-fallback', code: info.code, message: info.message };
  }
}

export async function removeQuestion(questionId: string): Promise<SyncStatus> {
  const existing = readLocal<Question[]>(
    STORAGE_KEYS.questions,
    STARTER_QUESTIONS
  );
  writeLocal(
    STORAGE_KEYS.questions,
    existing.filter((q) => q.id !== questionId)
  );

  try {
    const db = getFirebaseDb();
    await deleteDoc(doc(db, COLLECTIONS.questions, questionId));
    return { mode: 'firebase', lastSyncedAt: Date.now() };
  } catch (err) {
    const info = describeFirebaseError(err);
    return { mode: 'local-fallback', code: info.code, message: info.message };
  }
}

/**
 * Forces pushing all local topics, questions, and admin settings up to Firestore.
 */
export async function syncLocalToFirebase(
  topics: Topic[],
  questions: Question[]
): Promise<SyncStatus> {
  try {
    const db = getFirebaseDb();
    const topicBatch = writeBatch(db);
    for (const t of topics) {
      topicBatch.set(doc(db, COLLECTIONS.topics, t.id), t);
    }
    await topicBatch.commit();

    const CHUNK_SIZE = 400;
    for (let i = 0; i < questions.length; i += CHUNK_SIZE) {
      const slice = questions.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const q of slice) {
        batch.set(doc(db, COLLECTIONS.questions, q.id), q);
      }
      await batch.commit();
    }

    const adminRec = readLocal<AdminRecord>(
      STORAGE_KEYS.admin,
      DEFAULT_ADMIN_RECORD
    );
    await setDoc(doc(db, COLLECTIONS.settings, ADMIN_DOC_ID), adminRec);

    return { mode: 'firebase', lastSyncedAt: Date.now() };
  } catch (err) {
    const info = describeFirebaseError(err);
    return { mode: 'local-fallback', code: info.code, message: info.message };
  }
}

export async function getAdminRecord(): Promise<{
  record: AdminRecord;
  status: SyncStatus;
}> {
  try {
    const db = getFirebaseDb();
    const ref = doc(db, COLLECTIONS.settings, ADMIN_DOC_ID);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as AdminRecord;
      writeLocal(STORAGE_KEYS.admin, data);
      return { record: data, status: { mode: 'firebase', lastSyncedAt: Date.now() } };
    }
    // Seed initial hashed record
    await setDoc(ref, DEFAULT_ADMIN_RECORD);
    writeLocal(STORAGE_KEYS.admin, DEFAULT_ADMIN_RECORD);
    return {
      record: DEFAULT_ADMIN_RECORD,
      status: { mode: 'firebase', lastSyncedAt: Date.now() },
    };
  } catch (err) {
    const info = describeFirebaseError(err);
    const localRec = readLocal<AdminRecord>(
      STORAGE_KEYS.admin,
      DEFAULT_ADMIN_RECORD
    );
    return {
      record: localRec,
      status: { mode: 'local-fallback', code: info.code, message: info.message },
    };
  }
}

export async function verifyAdminCredentials(
  phone: string,
  password: string
): Promise<{ valid: boolean; record: AdminRecord; status: SyncStatus }> {
  const { record, status } = await getAdminRecord();
  const [phoneHash, passwordHash] = await Promise.all([
    hashWithSalt(phone, record.salt),
    hashWithSalt(password, record.salt),
  ]);
  const valid =
    phoneHash === record.phoneHash && passwordHash === record.passwordHash;
  return { valid, record, status };
}

export async function updateAdminCredentials(
  currentPassword: string,
  newPhone: string,
  newPassword: string
): Promise<{ ok: boolean; error?: string; status?: SyncStatus; maskedPhone?: string }> {
  const { record } = await getAdminRecord();
  const currentHash = await hashWithSalt(currentPassword, record.salt);
  if (currentHash !== record.passwordHash) {
    return { ok: false, error: 'Mật khẩu hiện tại không chính xác.' };
  }

  const trimmedPhone = newPhone.trim();
  const trimmedPass = newPassword.trim();
  if (!trimmedPhone || trimmedPhone.length < 6) {
    return { ok: false, error: 'Số điện thoại mới không hợp lệ.' };
  }
  if (!trimmedPass || trimmedPass.length < 4) {
    return { ok: false, error: 'Mật khẩu mới cần ít nhất 4 ký tự.' };
  }

  const newSalt = generateSalt();
  const [phoneHash, passwordHash] = await Promise.all([
    hashWithSalt(trimmedPhone, newSalt),
    hashWithSalt(trimmedPass, newSalt),
  ]);

  const updated: AdminRecord = {
    salt: newSalt,
    phoneHash,
    passwordHash,
    maskedPhone: maskPhoneNumber(trimmedPhone),
    updatedAt: Date.now(),
  };

  writeLocal(STORAGE_KEYS.admin, updated);

  try {
    const db = getFirebaseDb();
    await setDoc(doc(db, COLLECTIONS.settings, ADMIN_DOC_ID), updated);
    return {
      ok: true,
      maskedPhone: updated.maskedPhone,
      status: { mode: 'firebase', lastSyncedAt: Date.now() },
    };
  } catch (err) {
    const info = describeFirebaseError(err);
    return {
      ok: true,
      maskedPhone: updated.maskedPhone,
      status: { mode: 'local-fallback', code: info.code, message: info.message },
    };
  }
}

export function loadSavedGameSettings(): Partial<GameSettings> | null {
  return readLocal<Partial<GameSettings> | null>(STORAGE_KEYS.gameSettings, null);
}

export function persistGameSettings(settings: GameSettings): void {
  writeLocal(STORAGE_KEYS.gameSettings, settings);
}

export function createQuestionId(): string {
  return `q-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createTopicFromName(name: string): Topic {
  const cleanName = name.trim();
  return {
    id: slugifyVietnamese(cleanName),
    name: cleanName,
    defaultSelected: true,
    createdAt: Date.now(),
  };
}
