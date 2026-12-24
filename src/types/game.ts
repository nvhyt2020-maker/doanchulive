export type AppView = 'home' | 'admin' | 'setup' | 'live';

export interface Topic {
  id: string;
  name: string;
  defaultSelected: boolean;
  createdAt: number;
}

export interface Question {
  id: string;
  text: string;
  topicId: string;
  topicName: string;
  answers: string[];
  createdAt: number;
}

export interface ParsedQuestionDraft {
  tempId: string;
  text: string;
  topicName: string;
  answers: string[];
  isValid: boolean;
  issue?: string;
}

export interface AdminRecord {
  phoneHash: string;
  passwordHash: string;
  salt: string;
  maskedPhone?: string;
  updatedAt: number;
}

export interface GameTopicSelection {
  topicId: string;
  enabled: boolean;
  count: number;
}

export type StageLayoutMode = 'landscape' | 'vertical';

export interface GameSettings {
  secondsPerQuestion: number;
  topicSelections: GameTopicSelection[];
  backgroundUrls: string[];
  bgMusicUrl: string;
  correctSoundUrl: string;
  wrongSoundUrl: string;
  ignoreDiacritics: boolean;
  revealAnswers: boolean;
  autoAdvanceDelaySec: number;
  layoutMode: StageLayoutMode;
  tiktokEnabled: boolean;
  tiktokBridgeUrl: string;
  tiktokUsername: string;
}

export interface LiveQuestion extends Question {
  backgroundImage: string;
}

export type AnswerOutcome = 'correct' | 'wrong' | 'timeout' | 'skipped';

export interface AnswerRecord {
  questionId: string;
  questionText: string;
  topicName: string;
  userAnswer: string;
  correctAnswers: string[];
  outcome: AnswerOutcome;
  timeUsedSec: number;
  winnerNickname?: string;
  winnerUniqueId?: string;
}

export interface TikTokComment {
  id: string;
  uniqueId: string;
  nickname: string;
  avatar?: string;
  comment: string;
  timestamp: number;
}

export type TikTokConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'error';

export interface LeaderboardEntry {
  uniqueId: string;
  nickname: string;
  avatar?: string;
  score: number;
  lastCorrectAt: number;
}

export interface SyncStatus {
  mode: 'firebase' | 'local-fallback';
  message?: string;
  code?: string;
  lastSyncedAt?: number;
}
