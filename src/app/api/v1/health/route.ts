import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/server/db";
import { getGoogleConfig } from "@/lib/server/google-oauth";

export async function GET() {
  let dbOk = false;
  try {
    const pool = getDbPool();
    await pool.query("SELECT 1");
    dbOk = true;
  } catch {
    dbOk = false;
  }

  let dictionary: { version: string; wordCount: number; sha256: string } | null = null;
  try {
    const metaPath = path.join(process.cwd(), "public", "data", "dictionary-meta.json");
    if (fs.existsSync(metaPath)) {
      const m = JSON.parse(fs.readFileSync(metaPath, "utf8")) as {
        version: string;
        wordCount: number;
        sha256: string;
      };
      dictionary = {
        version: m.version,
        wordCount: m.wordCount,
        sha256: m.sha256,
      };
    }
  } catch {
    dictionary = null;
  }

  return NextResponse.json(
    {
      status: dbOk && dictionary ? "ok" : "degraded",
      apiVersion: "v1",
      database: dbOk ? "connected" : "unavailable",
      googleAuthConfigured: getGoogleConfig().configured,
      dictionary,
      timestamp: new Date().toISOString(),
    },
    {
      status: dbOk ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    }
  );
}
