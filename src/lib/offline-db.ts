"use client";

import type { BotDifficulty } from "@/core/game-engine";

export interface LocalPlayerProfile {
  id: string;
  displayName: string;
  avatarColor: string;
  createdAt: string;
}

export interface OfflineMatchPlayerState {
  id: string;
  displayName: string;
  avatarColor: string;
  isBot: boolean;
  difficulty?: BotDifficulty;
  score: number;
  validWords: number;
  invalidPenalties: number;
  offensivePenalties: number;
  timeouts: number;
  streak: number;
}

export interface OfflineMoveEntry {
  id: number;
  turnSeq: number;
  playerId: string;
  authorName: string;
  displayWord: string;
  isValid: boolean;
  isOffensive: boolean;
  isTimeout: boolean;
  resultCode: string;
  scoreDelta: number;
}

export interface ActiveOfflineMatch {
  id: string;
  mode: "local_multiplayer" | "bot";
  botDifficulty?: BotDifficulty;
  wordTarget: number;
  turnTimerSeconds: number;
  minWordLength: number;
  passThePhone: boolean;
  showHistory?: boolean;
  startingWord: string;
  currentWord: string;
  requiredLetter: string;
  successfulWordCount: number;
  turnSeq: number;
  activePlayerIndex: number;
  players: OfflineMatchPlayerState[];
  moves: OfflineMoveEntry[];
  updatedAt: string;
}

export interface LocalMatchHistoryRecord {
  id: string;
  mode: "local_multiplayer" | "bot";
  botDifficulty?: BotDifficulty;
  wordTarget: number;
  successfulWordCount: number;
  winnerName: string | null;
  isDraw: boolean;
  players: {
    displayName: string;
    avatarColor: string;
    isBot: boolean;
    score: number;
    validWords: number;
    finalRank: number;
  }[];
  completedAt: string;
}

export interface CachedDictionaryRecord {
  key: "active";
  version: string;
  wordCount: number;
  sha256: string;
  content: string;
  cachedAt: string;
}

const DB_NAME = "mword-offline-db";
const DB_VERSION = 1;
const ACTIVE_MATCH_KEY = "current";

export const LOCAL_AVATAR_COLORS = [
  "#1E2428",
  "#216E50",
  "#9A7432",
  "#9E4246",
  "#2D5F6F",
  "#4A535B",
] as const;

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable in this browser."));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("dictionary")) {
        db.createObjectStore("dictionary", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("local_profiles")) {
        db.createObjectStore("local_profiles", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("active_match")) {
        db.createObjectStore("active_match", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("local_matches")) {
        db.createObjectStore("local_matches", { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Could not open IndexedDB."));
  });
}

async function idbGet<T>(storeName: string, key: IDBValidKey): Promise<T | null> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

async function idbPut<T>(storeName: string, value: T): Promise<void> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

async function idbDelete(storeName: string, key: IDBValidKey): Promise<void> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

/* Dictionary cache */
export async function getCachedDictionary(): Promise<CachedDictionaryRecord | null> {
  try {
    return await idbGet<CachedDictionaryRecord>("dictionary", "active");
  } catch {
    return null;
  }
}

export async function saveCachedDictionary(rec: CachedDictionaryRecord): Promise<void> {
  await idbPut("dictionary", rec);
}

/* Temporary local profiles */
export async function getLocalProfiles(): Promise<LocalPlayerProfile[]> {
  try {
    const list = await idbGetAll<LocalPlayerProfile>("local_profiles");
    return list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [];
  }
}

export async function saveLocalProfile(profile: LocalPlayerProfile): Promise<void> {
  await idbPut("local_profiles", profile);
}

/* Interrupted match checkpoint recovery */
export async function getActiveOfflineMatch(): Promise<ActiveOfflineMatch | null> {
  try {
    const rec = await idbGet<{ key: string; match: ActiveOfflineMatch }>(
      "active_match",
      ACTIVE_MATCH_KEY
    );
    return rec?.match ?? null;
  } catch {
    return null;
  }
}

export async function saveActiveOfflineMatch(match: ActiveOfflineMatch): Promise<void> {
  await idbPut("active_match", { key: ACTIVE_MATCH_KEY, match });
}

export async function clearActiveOfflineMatch(): Promise<void> {
  await idbDelete("active_match", ACTIVE_MATCH_KEY);
}

/* Local match history (NEVER uploaded to online database) */
export async function getLocalMatchHistory(): Promise<LocalMatchHistoryRecord[]> {
  try {
    const list = await idbGetAll<LocalMatchHistoryRecord>("local_matches");
    return list.sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  } catch {
    return [];
  }
}

export async function saveLocalMatchHistory(record: LocalMatchHistoryRecord): Promise<void> {
  await idbPut("local_matches", record);
}

export async function clearLocalMatchHistory(): Promise<void> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("local_matches", "readwrite");
    tx.objectStore("local_matches").clear();
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}
