/**
 * Pure normalization helpers shared across server validation, offline play, and tests.
 * Zero DOM / Node / framework dependencies.
 */

export function normalizeWord(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isEnglishAlphabetOnly(word: string): boolean {
  return /^[a-z]+$/.test(word);
}

const LEET_MAP: Record<string, string> = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "6": "g",
  "7": "t",
  "8": "b",
  "@": "a",
  "$": "s",
  "!": "i",
  "|": "i",
  "+": "t",
};

/**
 * Normalizes a raw submission strictly for offensive/abusive word detection:
 * - lowercases
 * - decodes common leetspeak substitutions
 * - strips spaces, punctuation, underscores, hyphens, and separator symbols
 *
 * Matching is performed against whole normalized entries (never raw substrings)
 * so ordinary English words like "class", "classic", "assassin", "basement",
 * "grape", or "scunthorpe" are never falsely flagged.
 */
export function normalizeForOffensiveCheck(raw: string): string {
  const lowered = raw.trim().toLowerCase();
  let out = "";
  for (let i = 0; i < lowered.length; i++) {
    const ch = lowered[i];
    if (ch in LEET_MAP) {
      out += LEET_MAP[ch];
    } else if (ch >= "a" && ch <= "z") {
      out += ch;
    }
    // separators (space, ., -, _, *, /, etc.) are intentionally stripped
  }
  return out;
}

/**
 * Collapses consecutive repeated letters down to 1 ("fuuuuck" -> "fuck").
 * Used alongside uncollapsed matching to catch elongated bypass attempts.
 */
export function collapseRepeatedLetters(word: string): string {
  return word.replace(/([a-z])\1+/g, "$1");
}

/**
 * Collapses runs of 3+ identical letters down to 2 ("shiiiit" -> "shiit", "asss" -> "ass").
 */
export function collapseTripleLetters(word: string): string {
  return word.replace(/([a-z])\1{2,}/g, "$1$1");
}
