import fs from "node:fs";
import path from "node:path";
import type { WordDictionary } from "@/core/game-engine";
import { isEnglishAlphabetOnly, normalizeWord } from "@/core/game-engine";

if (typeof window !== "undefined") {
  throw new Error("src/lib/server/dictionary.ts cannot be imported in client code.");
}

declare global {
  var __mwordServerDict: WordDictionary | undefined;
}

/**
 * Loads the curated English dictionary file (`public/data/dictionary-en-v1.txt`)
 * once per server process into an O(1) Set.
 * Zero external dictionary API dependencies.
 */
export function getServerDictionary(): WordDictionary {
  if (globalThis.__mwordServerDict) {
    return globalThis.__mwordServerDict;
  }

  const dictPath = path.join(process.cwd(), "public", "data", "dictionary-en-v1.txt");
  const metaPath = path.join(process.cwd(), "public", "data", "dictionary-meta.json");

  const meta = fs.existsSync(metaPath)
    ? (JSON.parse(fs.readFileSync(metaPath, "utf8")) as { version?: string })
    : { version: "en-v1.0.0" };

  const raw = fs.readFileSync(dictPath, "utf8");
  const set = new Set<string>();
  for (const line of raw.split(/\r?\n/)) {
    const w = normalizeWord(line);
    if (w.length >= 2 && isEnglishAlphabetOnly(w)) {
      set.add(w);
    }
  }

  const dict: WordDictionary = {
    version: meta.version || "en-v1.0.0",
    get size() {
      return set.size;
    },
    has(word: string) {
      return set.has(normalizeWord(word));
    },
  };

  globalThis.__mwordServerDict = dict;
  return dict;
}
