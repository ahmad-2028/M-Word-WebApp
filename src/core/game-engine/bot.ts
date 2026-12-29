import { isEnglishAlphabetOnly, normalizeWord } from "./normalize";
import { isOffensiveWord } from "./offensive";
import type { WordDictionary } from "./types";

export type BotDifficulty = "easy" | "medium" | "hard";

/**
 * Deterministic seeded PRNG (Mulberry32) so bot behavior is reproducible in tests
 * and never relies on any external AI API.
 */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Common easy English words indexed by starting letter for Easy mode.
 * Every candidate is still validated against the authoritative dictionary,
 * duplicate set, and offensive-word filter before submission.
 */
const ENDING_DIFFICULTY: Record<string, number> = {
  x: 10,
  z: 9.5,
  q: 9.5,
  j: 9,
  v: 8,
  k: 7.5,
  y: 7,
  w: 6.5,
  u: 6,
  g: 5.5,
  f: 5.2,
  b: 5,
  h: 4.8,
  p: 4.5,
  d: 4,
  m: 3.8,
  c: 3.5,
  l: 3.2,
  o: 2.8,
  n: 2.5,
  r: 2.2,
  t: 2,
  a: 1.8,
  i: 1.8,
  s: 1.2,
  e: 1,
};

export interface BotIndex {
  readonly byLetter: ReadonlyMap<string, readonly string[]>;
  readonly countByLetter: ReadonlyMap<string, number>;
}

/**
 * Builds an indexed view of the loaded English dictionary grouped by first letter.
 * Filtering once keeps every bot turn < 2ms even with 274k words.
 */
export function buildBotIndex(words: Iterable<string>): BotIndex {
  const byLetter = new Map<string, string[]>();
  const countByLetter = new Map<string, number>();

  for (const raw of words) {
    const w = normalizeWord(raw);
    if (w.length < 2 || w.length > 18) continue;
    if (!isEnglishAlphabetOnly(w)) continue;
    if (isOffensiveWord(w)) continue;

    const first = w[0];
    const bucket = byLetter.get(first);
    if (bucket) bucket.push(w);
    else byLetter.set(first, [w]);
    countByLetter.set(first, (countByLetter.get(first) ?? 0) + 1);
  }

  // Deterministic ordering inside each bucket
  for (const bucket of byLetter.values()) {
    bucket.sort();
  }

  return { byLetter, countByLetter };
}

export interface PickBotWordOptions {
  requiredLetter: string;
  usedWords: ReadonlySet<string>;
  difficulty: BotDifficulty;
  dictionary: WordDictionary;
  index: BotIndex;
  minWordLength?: number;
  recentEndings?: readonly string[];
  rng?: () => number;
}

/**
 * Deterministic bot word selector obeying ALL human game rules:
 * - Easy: picks shorter, familiar-length words (3–6 chars) without strategic scoring.
 * - Medium: uses broader varied vocabulary (4–9 chars) and avoids repeating recent ending letters.
 * - Hard: evaluates strategic endings (preferring scarce/harder next letters and fewer remaining replies)
 *   over the full vocabulary while avoiding already-used and offensive words.
 */
export function pickBotWord(opts: PickBotWordOptions): string | null {
  const req = opts.requiredLetter.trim().toLowerCase().slice(0, 1);
  if (!req) return null;

  const minLen = Math.max(2, opts.minWordLength ?? 2);
  const rng = opts.rng ?? Math.random;
  const bucket = opts.index.byLetter.get(req);
  if (!bucket || bucket.length === 0) return null;

  const candidates = bucket.filter(
    (w) =>
      w.length >= minLen &&
      !opts.usedWords.has(w) &&
      opts.dictionary.has(w) &&
      !isOffensiveWord(w)
  );

  if (candidates.length === 0) return null;

  if (opts.difficulty === "easy") {
    // Prefer common, approachable lengths (3–6 letters)
    const easyPool = candidates.filter((w) => w.length >= Math.max(minLen, 3) && w.length <= 6);
    const pool = easyPool.length >= 10 ? easyPool : candidates;
    // Sample from the first 40% alphabetically-varied window with deterministic RNG
    const idx = Math.floor(rng() * pool.length);
    return pool[idx].toUpperCase();
  }

  if (opts.difficulty === "medium") {
    const recent = new Set((opts.recentEndings ?? []).slice(-3).map((c) => c.toLowerCase()));
    const variedPool = candidates.filter(
      (w) => w.length >= Math.max(minLen, 4) && w.length <= 9 && !recent.has(w[w.length - 1])
    );
    const fallbackPool = candidates.filter((w) => !recent.has(w[w.length - 1]));
    const pool =
      variedPool.length >= 8
        ? variedPool
        : fallbackPool.length >= 5
          ? fallbackPool
          : candidates;
    const idx = Math.floor(rng() * pool.length);
    return pool[idx].toUpperCase();
  }

  // Hard difficulty: strategic scoring to pick words leaving difficult endings
  // Sample deterministically across the full bucket for speed & variety
  const sampleSize = Math.min(candidates.length, 320);
  const step = Math.max(1, Math.floor(candidates.length / sampleSize));
  const recent = new Set((opts.recentEndings ?? []).slice(-2).map((c) => c.toLowerCase()));

  let bestScore = -Infinity;
  const topCandidates: string[] = [];

  for (let i = 0; i < candidates.length; i += step) {
    const word = candidates[i];
    const end = word[word.length - 1];
    const hardness = ENDING_DIFFICULTY[end] ?? 3;
    const remainingForEnd = opts.index.countByLetter.get(end) ?? 0;
    // Prefer letters with smaller dictionary buckets
    const scarcityBonus = remainingForEnd > 0 ? Math.max(0, 6 - Math.log10(remainingForEnd)) : 12;
    const lengthBonus = word.length >= 6 && word.length <= 12 ? 1.2 : 0;
    const varietyPenalty = recent.has(end) ? -1.5 : 0;
    const score = hardness + scarcityBonus + lengthBonus + varietyPenalty;

    if (score > bestScore + 0.01) {
      bestScore = score;
      topCandidates.length = 0;
      topCandidates.push(word);
    } else if (Math.abs(score - bestScore) <= 0.6) {
      topCandidates.push(word);
    }
  }

  if (topCandidates.length === 0) return candidates[0].toUpperCase();
  const chosen = topCandidates[Math.floor(rng() * topCandidates.length)];
  return chosen.toUpperCase();
}
