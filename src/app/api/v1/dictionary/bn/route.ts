import { NextRequest, NextResponse } from "next/server";
import { BN_GLOSSARY, transliterateEnglishToBangla } from "@/lib/bn-glossary";

const WORD_REGEX = /^[a-z]{2,40}$/;

const serverCache = new Map<string, { pronunciation: string; meaning: string | null }>();
const MAX_CACHE_ENTRIES = 2000;

function hasBengaliChars(text: string): boolean {
  return /[\u0980-\u09FF]/.test(text);
}

function cleanMeaning(raw: string, originalWord: string): string | null {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (!trimmed) return null;
  if (trimmed.toLowerCase() === originalWord.toLowerCase()) return null;
  if (!hasBengaliChars(trimmed)) return null;
  // Strip stray English boilerplate or trailing punctuation
  const cleaned = trimmed.replace(/[।.]+$/, "").slice(0, 64).trim();
  return cleaned || null;
}

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("word") ?? "";
  const word = raw.trim().toLowerCase();

  if (!WORD_REGEX.test(word)) {
    return NextResponse.json(
      { error: "Invalid word parameter" },
      { status: 400 }
    );
  }

  // 1. Curated local glossary (fastest & most accurate)
  const local = BN_GLOSSARY[word];
  if (local) {
    return NextResponse.json(
      {
        word,
        pronunciation: local[0],
        meaning: local[1],
        source: "local",
      },
      {
        headers: {
          "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
        },
      }
    );
  }

  // 2. Server memory cache
  const cached = serverCache.get(word);
  if (cached) {
    return NextResponse.json(
      {
        word,
        pronunciation: cached.pronunciation,
        meaning: cached.meaning,
        source: cached.meaning ? "online" : "phonetic",
      },
      {
        headers: {
          "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
        },
      }
    );
  }

  const pronunciation = transliterateEnglishToBangla(word);
  let meaning: string | null = null;

  // 3. Free public translation fallback with strict timeout (never blocks UX)
  try {
    const endpoint = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      word
    )}&langpair=en|bn`;
    const res = await fetch(endpoint, {
      method: "GET",
      signal: AbortSignal.timeout(2800),
      headers: { Accept: "application/json" },
    });

    if (res.ok) {
      const json = (await res.json()) as {
        responseData?: { translatedText?: string };
        matches?: Array<{ translation?: string; quality?: string | number }>;
      };
      const primary = json.responseData?.translatedText;
      if (typeof primary === "string") {
        meaning = cleanMeaning(primary, word);
      }
      if (!meaning && Array.isArray(json.matches)) {
        for (const match of json.matches) {
          if (typeof match.translation === "string") {
            const candidate = cleanMeaning(match.translation, word);
            if (candidate) {
              meaning = candidate;
              break;
            }
          }
        }
      }
    }
  } catch {
    // Graceful offline / timeout fallback
    meaning = null;
  }

  if (serverCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = serverCache.keys().next().value;
    if (firstKey) serverCache.delete(firstKey);
  }
  serverCache.set(word, { pronunciation, meaning });

  return NextResponse.json(
    {
      word,
      pronunciation,
      meaning,
      source: meaning ? "online" : "phonetic",
    },
    {
      headers: {
        "Cache-Control": meaning
          ? "public, max-age=86400, stale-while-revalidate=604800"
          : "public, max-age=300",
      },
    }
  );
}
