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

/**
 * Detects slash-separated letter/word hints (e.g. "M/A/I/M/A/I" or "Ăn/Bát/Cháo/Đá")
 * so the Live Game stage can render them as bold, scannable tiles.
 */
export function splitQuestionHintTiles(text: string): {
  stem: string;
  tiles: string[];
} {
  const trimmed = text.trim();
  const match = trimmed.match(/^(.*?)([:\?])\s*([^\s/]+(?:\/[^\s/]+){2,})\s*$/);
  if (!match) {
    const fallbackMatch = trimmed.match(
      /^(.*?)\s+((?:[^\s/]+\/){2,}[^\s/]+)\s*$/
    );
    if (!fallbackMatch) {
      return { stem: trimmed, tiles: [] };
    }
    return {
      stem: fallbackMatch[1].trim(),
      tiles: fallbackMatch[2]
        .split('/')
        .map((t) => t.trim())
        .filter(Boolean),
    };
  }

  return {
    stem: `${match[1].trim()}${match[2]}`,
    tiles: match[3]
      .split('/')
      .map((t) => t.trim())
      .filter(Boolean),
  };
}
