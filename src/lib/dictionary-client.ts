"use client";

import {
  buildBotIndex,
  createSetDictionary,
  type BotIndex,
  type WordDictionary,
} from "@/core/game-engine";
import { getCachedDictionary, saveCachedDictionary } from "@/lib/offline-db";

let cachedDict: WordDictionary | null = null;
let cachedIndex: BotIndex | null = null;
let cachedWordsByLetter: Map<string, string[]> | null = null;
let loadPromise: Promise<{ dictionary: WordDictionary; botIndex: BotIndex }> | null = null;

async function computeSha256Hex(text: string): Promise<string> {
  if (typeof crypto === "undefined" || !crypto.subtle) return "";
  const buf = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function hydrateFromText(text: string, version: string) {
  const lines = text.split(/\r?\n/).filter((w) => w.length >= 2);
  const dictionary = createSetDictionary(lines, version);
  const botIndex = buildBotIndex(lines);

  const byLetter = new Map<string, string[]>();
  for (const w of lines) {
    if (w.length >= 4 && w.length <= 8) {
      const ch = w[0];
      const bucket = byLetter.get(ch);
      if (bucket) {
        if (bucket.length < 400) bucket.push(w);
      } else {
        byLetter.set(ch, [w]);
      }
    }
  }

  cachedDict = dictionary;
  cachedIndex = botIndex;
  cachedWordsByLetter = byLetter;
  return { dictionary, botIndex };
}

/**
 * Offline-first dictionary loader:
 * 1. Returns in-memory cache immediately if already loaded.
 * 2. Reads verified copy from IndexedDB so gameplay works with zero internet.
 * 3. Only fetches `/data/dictionary-en-v1.txt` when not yet cached locally,
 *    verifies SHA-256 against `dictionary-meta.json`, and persists into IndexedDB.
 */
export async function loadOfflineDictionaryWithIndex(): Promise<{
  dictionary: WordDictionary;
  botIndex: BotIndex;
}> {
  if (cachedDict && cachedIndex) {
    return { dictionary: cachedDict, botIndex: cachedIndex };
  }
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    const idbRec = await getCachedDictionary();
    if (idbRec && idbRec.content && idbRec.wordCount > 1000) {
      return hydrateFromText(idbRec.content, idbRec.version);
    }

    const metaRes = await fetch("/data/dictionary-meta.json", { cache: "no-cache" });
    const meta = metaRes.ok
      ? ((await metaRes.json()) as { version: string; sha256: string; wordCount: number })
      : { version: "en-v1.0.0", sha256: "", wordCount: 0 };

    const res = await fetch("/data/dictionary-en-v1.txt", { cache: "force-cache" });
    if (!res.ok) throw new Error("Could not download English dictionary.");
    const text = await res.text();

    const actualSha = await computeSha256Hex(text);
    if (meta.sha256 && actualSha && meta.sha256 !== actualSha) {
      throw new Error("Dictionary integrity verification failed.");
    }

    const hydrated = hydrateFromText(text, meta.version);

    // Save persistently in IndexedDB for future offline sessions
    saveCachedDictionary({
      key: "active",
      version: meta.version,
      wordCount: hydrated.dictionary.size,
      sha256: actualSha || meta.sha256,
      content: text,
      cachedAt: new Date().toISOString(),
    }).catch(() => {});

    return hydrated;
  })().catch((err) => {
    loadPromise = null;
    throw err;
  });

  return loadPromise;
}

export async function loadClientDictionary(): Promise<WordDictionary> {
  const { dictionary } = await loadOfflineDictionaryWithIndex();
  return dictionary;
}

export function pickClientBotWord(
  requiredLetter: string,
  usedWords: ReadonlySet<string>
): string | null {
  const bucket = cachedWordsByLetter?.get(requiredLetter.toLowerCase());
  if (!bucket || bucket.length === 0) return null;
  const available = bucket.filter((w) => !usedWords.has(w));
  if (available.length === 0) return null;
  return available[Math.floor(Math.random() * available.length)].toUpperCase();
}
