import { isEnglishAlphabetOnly, normalizeWord } from "./normalize";
import { isOffensiveWord } from "./offensive";
import { SCORE_RULES } from "./scoring";
import type { ValidationInput, ValidationOutcome, WordDictionary } from "./types";

export const REMOVED_WORD_LABEL = "Removed word";

/**
 * Core M-Word validation pipeline.
 *
 * Precedence (strictly enforced):
 * 1. Offensive/adult/abusive word check (takes priority over ALL ordinary checks!) -> -2
 * 2. Alphabet-only format check (rejects numbers, spaces, hyphens, punctuation, abbreviations) -> -0.5
 * 3. Minimum length (>= 2 by default) -> -0.5
 * 4. Required starting letter -> -0.5
 * 5. Not already used in this match -> -0.5
 * 6. Valid English dictionary word -> -0.5 if missing
 * 7. Accepted valid word -> +1
 */
export function validateMove(input: ValidationInput): ValidationOutcome {
  const required = input.requiredLetter.trim().toUpperCase().slice(0, 1);
  const minLen = Math.max(2, input.minWordLength ?? 2);
  const normalized = normalizeWord(input.rawWord);

  // 1. Offensive check ALWAYS runs first (even if wrong letter, repeated, or leetspeak)
  if (isOffensiveWord(input.rawWord, input.extraOffensiveWords)) {
    return {
      isValid: false,
      isOffensive: true,
      code: "OFFENSIVE_WORD",
      scoreReason: "offensive_word",
      scoreDelta: SCORE_RULES.OFFENSIVE_WORD,
      normalizedWord: normalized,
      displayWord: REMOVED_WORD_LABEL,
      title: "Inappropriate word",
      detail: `Removed from history. Penalty: ${SCORE_RULES.OFFENSIVE_WORD} pts. Next player starts with "${required}".`,
      nextRequiredLetter: required,
      incrementsWordCount: false,
    };
  }

  // 2. Empty or non-alphabet characters (numbers, hyphens, dots, spaces, emojis)
  if (!normalized || !isEnglishAlphabetOnly(normalized)) {
    return {
      isValid: false,
      isOffensive: false,
      code: "INVALID_FORMAT",
      scoreReason: "invalid_format",
      scoreDelta: SCORE_RULES.INVALID_WORD,
      normalizedWord: normalized,
      displayWord: input.rawWord.trim().slice(0, 40) || "—",
      title: "Invalid word format",
      detail: `Use English letters A–Z only (no spaces, numbers, or punctuation). Penalty: ${SCORE_RULES.INVALID_WORD} pts.`,
      nextRequiredLetter: required,
      incrementsWordCount: false,
    };
  }

  const upper = normalized.toUpperCase();

  // 3. Minimum length (MVP requires >= 2 letters)
  if (normalized.length < minLen) {
    return {
      isValid: false,
      isOffensive: false,
      code: "TOO_SHORT",
      scoreReason: "too_short",
      scoreDelta: SCORE_RULES.INVALID_WORD,
      normalizedWord: normalized,
      displayWord: upper,
      title: `Too short (min ${minLen} letters)`,
      detail: `"${upper}" is too short. Penalty: ${SCORE_RULES.INVALID_WORD} pts.`,
      nextRequiredLetter: required,
      incrementsWordCount: false,
    };
  }

  // 4. Required starting letter
  if (upper[0] !== required) {
    return {
      isValid: false,
      isOffensive: false,
      code: "WRONG_START_LETTER",
      scoreReason: "wrong_start_letter",
      scoreDelta: SCORE_RULES.INVALID_WORD,
      normalizedWord: normalized,
      displayWord: upper,
      title: "Wrong starting letter",
      detail: `"${upper}" starts with "${upper[0]}", expected "${required}". Penalty: ${SCORE_RULES.INVALID_WORD} pts.`,
      nextRequiredLetter: required,
      incrementsWordCount: false,
    };
  }

  // 5. Duplicate word in the same match
  if (input.usedWords.has(normalized)) {
    return {
      isValid: false,
      isOffensive: false,
      code: "ALREADY_USED",
      scoreReason: "already_used",
      scoreDelta: SCORE_RULES.INVALID_WORD,
      normalizedWord: normalized,
      displayWord: upper,
      title: "Already used",
      detail: `"${upper}" was already played in this match. Penalty: ${SCORE_RULES.INVALID_WORD} pts.`,
      nextRequiredLetter: required,
      incrementsWordCount: false,
    };
  }

  // 6. Dictionary lookup
  if (!input.dictionary.has(normalized)) {
    return {
      isValid: false,
      isOffensive: false,
      code: "NOT_IN_DICTIONARY",
      scoreReason: "not_in_dictionary",
      scoreDelta: SCORE_RULES.INVALID_WORD,
      normalizedWord: normalized,
      displayWord: upper,
      title: "Word not found",
      detail: `"${upper}" is not in the English dictionary. Penalty: ${SCORE_RULES.INVALID_WORD} pts.`,
      nextRequiredLetter: required,
      incrementsWordCount: false,
    };
  }

  // 7. Valid accepted word!
  const nextRequiredLetter = upper[upper.length - 1];
  return {
    isValid: true,
    isOffensive: false,
    code: "VALID_WORD",
    scoreReason: "valid_word",
    scoreDelta: SCORE_RULES.VALID_WORD,
    normalizedWord: normalized,
    displayWord: upper,
    title: "Correct word!",
    detail: `${upper} accepted (+${SCORE_RULES.VALID_WORD}). Next word starts with "${nextRequiredLetter}".`,
    nextRequiredLetter,
    incrementsWordCount: true,
  };
}

export function createSetDictionary(
  words: Iterable<string>,
  version = "en-v1.0.0"
): WordDictionary {
  const set = new Set<string>();
  for (const w of words) {
    const n = normalizeWord(w);
    if (n.length >= 2 && isEnglishAlphabetOnly(n)) {
      set.add(n);
    }
  }
  return {
    version,
    get size() {
      return set.size;
    },
    has(word: string) {
      return set.has(normalizeWord(word));
    },
  };
}

export function nextTurnIndex(currentIndex: number, totalPlayers: number): number {
  if (totalPlayers <= 0) return 0;
  return (currentIndex + 1) % totalPlayers;
}
