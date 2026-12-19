/**
 * Converts a Vietnamese topic name into a deterministic Firestore-safe document ID.
 */
export function slugifyVietnamese(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `chu-de-${Date.now()}`;
}

/**
 * Strips Vietnamese diacritics for optional accent-insensitive answer checking.
 */
export function stripVietnameseDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

/**
 * Normalizes a player answer or reference answer before comparison.
 */
export function normalizeAnswer(input: string, ignoreDiacritics: boolean): string {
  let clean = input
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.,!?;:"'“”‘’()[\]]+/g, '')
    .trim();

  if (ignoreDiacritics) {
    clean = stripVietnameseDiacritics(clean);
  }
  return clean;
}

export function isAnswerCorrect(
  userInput: string,
  acceptedAnswers: string[],
  ignoreDiacritics: boolean
): boolean {
  const normalizedUser = normalizeAnswer(userInput, ignoreDiacritics);
  if (!normalizedUser) return false;
  return acceptedAnswers.some(
    (ans) => normalizeAnswer(ans, ignoreDiacritics) === normalizedUser
  );
}

/**
 * Validates that a user-provided image or audio URL uses a safe scheme.
 * Blocks javascript:, data:, and vbscript: URLs.
 */
export function isSafeMediaUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/src/assets/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Validates that a TikTok bridge WebSocket URL uses ws: or wss:.
 */
export function isSafeWebSocketUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'ws:' || parsed.protocol === 'wss:';
  } catch {
    return false;
  }
}

/**
 * Fisher-Yates shuffle returning a new array without mutating the source.
 */
export function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export interface ParsedQuestionDisplay {
  leadIn: string;
  clueText: string;
  tiles: string[];
}

/**
 * Splits a question into:
 * - leadIn: introductory instruction ("Ghép từ...", "Điền từ còn thiếu vào câu tục ngữ sau:")
 * - tiles: slash-separated letter/word hints (supports "/", "\", "／", "＼", e.g. "M/A/I/M/A/I" or "Á\C\U\N\N\H\B\Ố")
 * - clueText: text clue after a colon when no slash tiles are present
 */
export function splitQuestionHintTiles(text: string): ParsedQuestionDisplay {
  const trimmed = text.trim();
  const sepClass = '[/\\\\／＼]';
  const nonSep = '[^\\s/\\\\／＼]';
  const tileSeq = `${nonSep}+(?:\\s*${sepClass}\\s*${nonSep}+){2,}`;

  // Case 1: Slash/backslash-separated tiles after ":" or "?"
  const tileAfterPunct = trimmed.match(
    new RegExp(`^(.*?)([:?])\\s*(${tileSeq})\\s*$`)
  );
  if (tileAfterPunct) {
    return {
      leadIn: `${tileAfterPunct[1].trim()}${tileAfterPunct[2]}`,
      clueText: '',
      tiles: tileAfterPunct[3]
        .split(new RegExp(sepClass))
        .map((t) => t.trim())
        .filter(Boolean),
    };
  }

  // Case 2: Slash/backslash-separated tiles after whitespace
  const tileAfterSpace = trimmed.match(
    new RegExp(`^(.*?)\\s+(${tileSeq})\\s*$`)
  );
  if (tileAfterSpace) {
    return {
      leadIn: tileAfterSpace[1].trim(),
      clueText: '',
      tiles: tileAfterSpace[2]
        .split(new RegExp(sepClass))
        .map((t) => t.trim())
        .filter(Boolean),
    };
  }

  // Case 3: Colon separating lead-in prompt and clue text (proverbs, riddles, fill-in-the-blank)
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx > 0 && colonIdx < trimmed.length - 1) {
    const before = trimmed.slice(0, colonIdx + 1).trim();
    const after = trimmed.slice(colonIdx + 1).trim();
    if (before && after) {
      return {
        leadIn: before,
        clueText: after,
        tiles: [],
      };
    }
  }

  // Case 4: Single-sentence question without explicit lead-in separator
  return {
    leadIn: '',
    clueText: trimmed,
    tiles: [],
  };
}
